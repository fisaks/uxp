import { PhotoImageSize } from "@pic/common";
import { mkdir, rename, stat } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { picConfig } from "../pic.config";

/** Longest side in pixels. 1600 is enough for a phone, a TV and a Chromecast; the original is only fetched on zoom. */
const LONG_SIDE: Record<PhotoImageSize, number> = { thumb: 400, preview: 1600 };
const QUALITY: Record<PhotoImageSize, number> = { thumb: 70, preview: 80 };

const running = new Map<string, Promise<string>>();

/** Named after the content hash, so a changed file gets a new image and two photos with the same content share one. */
export function derivedPath(sha256: string, size: PhotoImageSize): string {
    return path.join(picConfig.cacheDir, size, sha256.slice(0, 2), `${sha256}.webp`);
}

async function exists(file: string): Promise<boolean> {
    return stat(file).then(
        () => true,
        () => false,
    );
}

/** The cached image, made first when it is not there yet. Several requests for the same image share one job. */
export function ensureDerived(original: string, sha256: string, size: PhotoImageSize): Promise<string> {
    const target = derivedPath(sha256, size);
    const key = `${size}/${sha256}`;
    let job = running.get(key);
    if (!job) {
        job = make(original, target, size).finally(() => running.delete(key));
        running.set(key, job);
    }
    return job;
}

async function make(original: string, target: string, size: PhotoImageSize): Promise<string> {
    if (await exists(target)) return target;
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    await sharp(original, { failOn: "none" })
        .rotate()
        .resize({ width: LONG_SIDE[size], height: LONG_SIDE[size], fit: "inside", withoutEnlargement: true })
        .webp({ quality: QUALITY[size] })
        .toFile(temp);
    await rename(temp, target);
    return target;
}
