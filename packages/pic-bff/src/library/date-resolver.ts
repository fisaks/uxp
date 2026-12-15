import { DateTime } from "luxon";
import { PhotoDateSource } from "@pic/common";
import { picConfig } from "../pic.config";

export type DateInput = {
    /** File name with extension, no folders. */
    fileName: string;
    /** EXIF DateTimeOriginal as exiftool prints it, "2014:01:19 20:23:28". */
    exifDateTimeOriginal?: string;
    /** EXIF OffsetTimeOriginal, "+02:00". Only newer phones write it. */
    exifOffset?: string;
    mtimeMs: number;
};

export type ResolvedDate = { takenAt: DateTime; source: PhotoDateSource };

const FILE_NAME_PATTERNS: { regex: RegExp; format: string }[] = [
    // 20140119_202328.jpg, IMG_20140119_202328.jpg
    { regex: /(?<!\d)\d{8}_\d{6}(?!\d)/, format: "yyyyMMdd_HHmmss" },
    // 2014-01-19 20.23.28.jpg
    { regex: /(?<!\d)\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}(?!\d)/, format: "yyyy-MM-dd HH.mm.ss" },
];

const MIN_YEAR = 1990;

function plausible(date: DateTime): boolean {
    return date.isValid && date.year >= MIN_YEAR && date <= DateTime.now().plus({ days: 1 });
}

function fromExif(value: string, offset: string | undefined): DateTime | undefined {
    const zone = offset && /^[+-]\d{2}:\d{2}$/.test(offset) ? `UTC${offset}` : picConfig.timezone;
    const date = DateTime.fromFormat(value.trim().slice(0, 19), "yyyy:MM:dd HH:mm:ss", { zone });
    return plausible(date) ? date.setZone(picConfig.timezone) : undefined;
}

function fromFileName(fileName: string): DateTime | undefined {
    for (const { regex, format } of FILE_NAME_PATTERNS) {
        const match = regex.exec(fileName);
        if (!match) continue;
        const date = DateTime.fromFormat(match[0], format, { zone: picConfig.timezone });
        if (plausible(date)) return date;
    }
    return undefined;
}

/** The one place that decides when a photo was taken: EXIF, then date in the file name, then file mtime (a guess). */
export function resolveTakenAt(input: DateInput): ResolvedDate {
    if (input.exifDateTimeOriginal) {
        const date = fromExif(input.exifDateTimeOriginal, input.exifOffset);
        if (date) return { takenAt: date, source: "exif" };
    }
    const fromName = fromFileName(input.fileName);
    if (fromName) return { takenAt: fromName, source: "filename" };
    return { takenAt: DateTime.fromMillis(input.mtimeMs, { zone: picConfig.timezone }), source: "mtime" };
}
