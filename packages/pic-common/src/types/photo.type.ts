/** Where a photo's taken-at time was read from, best first. */
export type PhotoDateSource = "exif" | "filename" | "mtime";

/** What the viewer's info panel shows about one photo. */
export type PhotoInfo = {
    id: number;
    /** Path below the library root. */
    relPath: string;
    /** ISO time with the zone offset. */
    takenAt: string;
    takenAtSource: PhotoDateSource;
    cameraModel: string | null;
    width: number | null;
    height: number | null;
    /** Bytes of the original. */
    size: number;
    mimeType: string;
};
