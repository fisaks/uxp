import { PhotoImageSize, RedEyeSpot } from "@pic/common";
import { createHash } from "crypto";
import { mkdir, readdir, rename, stat, unlink } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { picConfig } from "../pic.config";
import { applyRedEye } from "./red-eye";

/** Longest side in pixels. 3840 fills a 4K screen or projector; a smaller original is not enlarged. The original is only fetched on zoom. */
const LONG_SIDE: Record<PhotoImageSize, number | undefined> = { thumb: 400, preview: 3840, full: undefined };
const QUALITY: Record<PhotoImageSize, number> = { thumb: 70, preview: 80, full: 92 };

const running = new Map<string, Promise<string>>();

/** What the user did to a photo on top of its file: the images are made with it. */
export type ImageLook = { rotation: number; redEye: RedEyeSpot[] | null };

/** The part of an image name or `?v=` that stands for the look: a turn (`_r90`) and the red-eye fixes (`_e` and a hash of them). Empty for an untouched photo. */
export function lookSuffix({ rotation, redEye }: ImageLook): string {
    const turn = rotation ? `_r${rotation}` : "";
    const fixes = redEye?.length ? `_e${createHash("sha1").update(JSON.stringify(redEye)).digest("hex").slice(0, 9)}` : "";
    return turn + fixes;
}

/** Named after the content hash and the look, so a changed file or a new fix gives a new image and two photos with the same content and look share one. */
export function derivedPath(sha256: string, size: PhotoImageSize, look: ImageLook): string {
    return path.join(picConfig.cacheDir, size, sha256.slice(0, 2), `${sha256}${lookSuffix(look)}.${size === "full" ? "jpg" : "webp"}`);
}

/** Deletes every cached image of this content, whatever look it was made with. */
export async function deleteDerived(sha256: string): Promise<void> {
    for (const size of ["thumb", "preview", "full"] as const) {
        const folder = path.dirname(derivedPath(sha256, size, { rotation: 0, redEye: null }));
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

async function make(original: string, target: string, size: PhotoImageSize, { rotation, redEye }: ImageLook): Promise<string> {
    if (await exists(target)) return target;
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    // First the EXIF orientation, then the red-eye fixes (placed in the oriented photo), then the turn the user gave.
    let oriented = sharp(original, { failOn: "none" }).autoOrient();
    if (redEye?.length) {
        const { data, info } = await oriented.removeAlpha().raw().toBuffer({ resolveWithObject: true });
        applyRedEye({ data, width: info.width, height: info.height, channels: info.channels }, redEye);
        oriented = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
    }
    const turned = oriented.rotate(rotation);
    const long = LONG_SIDE[size];
    const sized = long ? turned.resize({ width: long, height: long, fit: "inside", withoutEnlargement: true }) : turned;
    await (size === "full" ? sized.jpeg({ quality: QUALITY[size] }) : sized.webp({ quality: QUALITY[size] })).toFile(temp);
    await rename(temp, target);
    return target;
}
