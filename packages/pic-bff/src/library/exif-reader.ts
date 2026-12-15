import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);
const CHUNK_SIZE = 200;

export type ExifInfo = {
    dateTimeOriginal?: string;
    offsetTimeOriginal?: string;
    cameraModel?: string;
    mimeType?: string;
    /** Pixels as stored; orientation 5-8 means the photo is shown turned a quarter, so width and height swap. */
    width?: number;
    height?: number;
    orientation?: number;
};

type ExiftoolRow = { SourceFile: string; DateTimeOriginal?: string | number; OffsetTimeOriginal?: string; Model?: string | number; MIMEType?: string; ImageWidth?: number; ImageHeight?: number; Orientation?: number };

/** Reads EXIF with the exiftool binary (a documented requirement). Keys of the result are the paths given. */
export async function readExif(paths: string[]): Promise<Map<string, ExifInfo>> {
    const result = new Map<string, ExifInfo>();
    for (let i = 0; i < paths.length; i += CHUNK_SIZE) {
        const chunk = paths.slice(i, i + CHUNK_SIZE);
        // exiftool exits 1 when some file is unreadable but still prints the rest
        const { stdout } = await execFileAsync(
            "exiftool",
            ["-json", "-n", "-DateTimeOriginal", "-OffsetTimeOriginal", "-Model", "-MIMEType", "-ImageWidth", "-ImageHeight", "-Orientation", ...chunk],
            { maxBuffer: 64 * 1024 * 1024 },
        ).catch((error: { stdout?: string }) => {
            if (error.stdout) return { stdout: error.stdout };
            throw error;
        });
        for (const row of JSON.parse(stdout || "[]") as ExiftoolRow[]) {
            result.set(row.SourceFile, {
                dateTimeOriginal: row.DateTimeOriginal === undefined ? undefined : String(row.DateTimeOriginal),
                offsetTimeOriginal: row.OffsetTimeOriginal,
                cameraModel: row.Model === undefined ? undefined : String(row.Model),
                mimeType: row.MIMEType,
                width: row.ImageWidth,
                height: row.ImageHeight,
                orientation: row.Orientation,
            });
        }
    }
    return result;
}
