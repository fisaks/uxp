import { PhotoImageSize } from "@pic/common";
import { mkdir, rename, stat } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { picConfig } from "../pic.config";

/** Longest side in pixels. 3840 fills a 4K screen or projector; a smaller original is not enlarged. The original is only fetched on zoom. */
const LONG_SIDE: Record<PhotoImageSize, number | undefined> = { thumb: 400, preview: 3840, full: undefined };
const QUALITY: Record<PhotoImageSize, number> = { thumb: 70, preview: 80, full: 92 };

const running = new Map<string, Promise<string>>();

/** Named after the content hash, so a changed file gets a new image and two photos with the same content share one. A turn given by the user is part of the name. */
export function derivedPath(sha256: string, size: PhotoImageSize, rotation = 0): string {
    return path.join(picConfig.cacheDir, size, sha256.slice(0, 2), `${sha256}${rotation ? `_r${rotation}` : ""}.${size === "full" ? "jpg" : "webp"}`);
}

export const ROTATIONS = [0, 90, 180, 270];

async function exists(file: string): Promise<boolean> {
    return stat(file).then(
        () => true,
        () => false,
    );
}

/** The cached image, made first when it is not there yet. Several requests for the same image share one job. */
export function ensureDerived(original: string, sha256: string, size: PhotoImageSize, rotation = 0): Promise<string> {
    const target = derivedPath(sha256, size, rotation);
    const key = `${size}/${sha256}/${rotation}`;
    let job = running.get(key);
    if (!job) {
        job = make(original, target, size, rotation).finally(() => running.delete(key));
        running.set(key, job);
    }
    return job;
}

async function make(original: string, target: string, size: PhotoImageSize, rotation: number): Promise<string> {
    if (await exists(target)) return target;
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.tmp`;
    // First the EXIF orientation, then the turn the user gave.
    const turned = sharp(original, { failOn: "none" }).autoOrient().rotate(rotation);
    const long = LONG_SIDE[size];
    const sized = long ? turned.resize({ width: long, height: long, fit: "inside", withoutEnlargement: true }) : turned;
    await (size === "full" ? sized.jpeg({ quality: QUALITY[size] }) : sized.webp({ quality: QUALITY[size] })).toFile(temp);
    await rename(temp, target);
    return target;
}
