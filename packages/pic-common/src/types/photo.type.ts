/** Where a photo's taken-at time came from: read from the file (best first) or set by hand. A scan never overwrites `manual`. */
export type PhotoDateSource = "exif" | "filename" | "mtime" | "manual";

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
    /** Free text about the photo, shared by the house. */
    caption: string | null;
    /** Whether the current user has hearted it. */
    favorite: boolean;
};

export type SetFavoriteRequest = { favorite: boolean };

/** An empty text clears the caption. */
export type SetCaptionRequest = { caption: string };
