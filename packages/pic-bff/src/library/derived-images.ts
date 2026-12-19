import { AdjustSettings, PhotoImageSize, RedEyeSpot } from "@pic/common";
import { createHash } from "crypto";
import { mkdir, readdir, rename, stat, unlink } from "fs/promises";
import path from "path";
import sharp, { Sharp } from "sharp";
import { picConfig } from "../pic.config";
import { applyAdjust, sharpenOptions } from "./adjust";
import { applyRedEye } from "./red-eye";

/** Longest side in pixels. 3840 fills a 4K screen or projector; a smaller original is not enlarged. The original is only fetched on zoom. */
/** The longest side of a cached preview. */
export const PREVIEW_LONG_SIDE = 3840;
const LONG_SIDE: Record<PhotoImageSize, number | undefined> = { thumb: 400, preview: PREVIEW_LONG_SIDE, full: undefined };
const QUALITY: Record<PhotoImageSize, number> = { thumb: 70, preview: 80, full: 92 };

/** At most this many photos are decoded to raw pixels at once. */
const rawSlots = {
    free: 3,
    waiting: [] as Array<() => void>,
    async acquire(): Promise<void> {
        if (this.free > 0) this.free--;
        else await new Promise<void>((resolve) => this.waiting.push(resolve));
    },
    release(): void {
        const next = this.waiting.shift();
        if (next) next();
        else this.free++;
    },
};

const running = new Map<string, Promise<string>>();

/** What the user did to a photo on top of its file: the images are made with it. */
export type ImageLook = { rotation: number; redEye: RedEyeSpot[] | null; adjust: AdjustSettings | null };

const NO_LOOK: ImageLook = { rotation: 0, redEye: null, adjust: null };

/** The part of an image name or `?v=` that stands for the look: a turn (`_r90`), the red-eye fixes (`_e` and a hash of them) and the adjustment (`_a` and a hash). Empty for an untouched photo. */
export function lookSuffix({ rotation, redEye, adjust }: ImageLook): string {
    const turn = rotation ? `_r${rotation}` : "";
    const fixes = redEye?.length ? `_e${createHash("sha1").update(JSON.stringify(redEye)).digest("hex").slice(0, 9)}` : "";
    const adjusted = adjust ? `_a${createHash("sha1").update(JSON.stringify(adjust)).digest("hex").slice(0, 9)}` : "";
    return turn + fixes + adjusted;
}

/** Named after the content hash and the look, so a changed file or a new fix gives a new image and two photos with the same content and look share one. */
export function derivedPath(sha256: string, size: PhotoImageSize, look: ImageLook): string {
    return path.join(picConfig.cacheDir, size, sha256.slice(0, 2), derivedName(sha256, size, look));
}

const derivedName = (sha256: string, size: PhotoImageSize, look: ImageLook): string => `${sha256}${lookSuffix(look)}.${size === "full" ? "jpg" : "webp"}`;

/** The file names (all sizes) that photos with these looks use: what must stay in the cache. */
function namesInUse(photos: Array<{ sha256: string } & ImageLook>): Set<string> {
    const names = new Set<string>();
    for (const p of photos) for (const size of SIZES) names.add(derivedName(p.sha256, size, p));
    return names;
}

const SIZES = ["thumb", "preview", "full"] as const;
/** A file younger than this may be an image being made right now. */
const YOUNG_MS = 60 * 1000;

/**
 * Deletes the cached images of this content that no photo with the content uses any more (a look the photo left: a turn, a red-eye fix
 * taken back). `photos` are ALL photos with this sha256, also those in the Trash.
 */
export async function pruneDerived(sha256: string, photos: Array<{ sha256: string } & ImageLook>): Promise<void> {
    const keep = namesInUse(photos);
    for (const size of SIZES) {
        const folder = path.dirname(derivedPath(sha256, size, NO_LOOK));
        const names = await readdir(folder).catch(() => [] as string[]);
        // A .tmp is an image being made right now (renamed when ready); the sweep removes the ones left behind.
        for (const name of names) if (name.startsWith(sha256) && !name.endsWith(".tmp") && !keep.has(name)) await unlink(path.join(folder, name)).catch(() => undefined);
    }
}

/** Deletes every cached image (and leftover temp file) that no photo uses and that is older than a minute. Returns how many files and bytes went. */
export async function sweepDerived(photos: Array<{ sha256: string } & ImageLook>): Promise<{ files: number; bytes: number }> {
    const keep = namesInUse(photos);
    const result = { files: 0, bytes: 0 };
    const limit = Date.now() - YOUNG_MS;
    for (const size of SIZES) {
        const root = path.join(picConfig.cacheDir, size);
        for (const sub of await readdir(root).catch(() => [] as string[])) {
            const folder = path.join(root, sub);
            for (const name of await readdir(folder).catch(() => [] as string[])) {
                if (keep.has(name)) continue;
                const file = path.join(folder, name);
                const info = await stat(file).catch(() => undefined);
                if (!info?.isFile() || info.mtimeMs > limit) continue;
                if (await unlink(file).then(() => true, () => false)) {
                    result.files++;
                    result.bytes += info.size;
                }
            }
        }
    }
    return result;
}

/** Deletes every cached image of this content, whatever look it was made with. */
export async function deleteDerived(sha256: string): Promise<void> {
    for (const size of SIZES) {
        const folder = path.dirname(derivedPath(sha256, size, NO_LOOK));
        const names = await readdir(folder).catch(() => [] as string[]);
        for (const name of names) if (name.startsWith(sha256)) await unlink(path.join(folder, name)).catch(() => undefined);
    }
}

async function exists(file: string): Promise<boolean> {
    return stat(file).then(
        () => true,
        () => false,
    );
}

/** The cached image, made first when it is not there yet. Several requests for the same image share one job. */
export function ensureDerived(original: string, sha256: string, size: PhotoImageSize, look: ImageLook): Promise<string> {
    const target = derivedPath(sha256, size, look);
    const key = `${size}/${sha256}${lookSuffix(look)}`;
    let job = running.get(key);
    if (!job) {
        job = make(original, target, size, look).finally(() => running.delete(key));
        running.set(key, job);
    }
    return job;
}

/** The photo with the red-eye fixes and the adjustment of the look, turned and cut to the longest side (the whole photo when `long` is undefined), ready to be encoded. */
export async function render(original: string, { rotation, redEye, adjust }: ImageLook, long: number | undefined): Promise<Sharp> {
    // First the EXIF orientation, then the red-eye fixes (placed in the oriented photo) and the adjustment on the original colours, then the turn the user gave.
    let image = sharp(original, { failOn: "none" }).autoOrient();
    // Cut down first: the red-eye spots are fractions and the adjustment is per pixel, so they give the same look on fewer pixels (a 50 MP photo decoded to raw is 150 MB).
    if (long) image = image.resize({ width: long, height: long, fit: "inside", withoutEnlargement: true });
    // The long side of the image as it is decoded below (already cut down), which it always is when there is an adjustment (the only time it sharpens).
    let photoLong = 0;
    if (redEye?.length || adjust) {
        // A decoded photo is 12 to 64 MB: only a few at a time.
        await rawSlots.acquire();
        try {
            const { data, info } = await image.removeAlpha().raw().toBuffer({ resolveWithObject: true });
            const pixels = { data, width: info.width, height: info.height, channels: info.channels };
            photoLong = Math.max(info.width, info.height);
            if (redEye?.length) applyRedEye(pixels, redEye);
            if (adjust) applyAdjust(pixels, adjust);
            image = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
        } finally {
            rawSlots.release();
        }
    }
    image = image.rotate(rotation);
    // Sharpening comes last, on the image at its final size (never enlarged, so at most the photo's own size).
    const sharpen = adjust?.sharpness ? sharpenOptions(adjust.sharpness, photoLong) : null;
    return sharpen ? image.sharpen(sharpen) : image;
}

async function make(original: string, target: string, size: PhotoImageSize, look: ImageLook): Promise<string> {
    if (await exists(target)) return target;
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    const sized = await render(original, look, LONG_SIDE[size]);
    await (size === "full" ? sized.jpeg({ quality: QUALITY[size] }) : sized.webp({ quality: QUALITY[size] })).toFile(temp);
    await rename(temp, target);
    return target;
}
