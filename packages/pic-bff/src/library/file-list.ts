import { createHash } from "crypto";
import { createReadStream } from "fs";
import { readdir } from "fs/promises";
import path from "path";

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".tif", ".tiff", ".bmp"]);
/** Leftovers of old viewer programs: folder thumbnails and rotated copies (`IMG_1_r1.jpg`, `IMG_1_r1_e.jpg`). */
const JUNK_NAME = /^folder\.jpg$|_r1(_e)?\.jpe?g$/i;

export function isPhotoFile(fileName: string): boolean {
    return !fileName.startsWith(".") && PHOTO_EXTENSIONS.has(path.extname(fileName).toLowerCase()) && !JUNK_NAME.test(fileName);
}

/** Paths below root of every photo in the library. Hidden files and folders and everything that is not a photo are skipped. */
export async function listPhotos(root: string, dir: string = root, found: string[] = []): Promise<string[]> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith(".")) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await listPhotos(root, full, found);
        else if (isPhotoFile(entry.name)) found.push(path.relative(root, full));
    }
    return found;
}

export function sha256(file: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const hash = createHash("sha256");
        createReadStream(file)
            .on("data", (chunk) => hash.update(chunk))
            .on("end", () => resolve(hash.digest("hex")))
            .on("error", reject);
    });
}
