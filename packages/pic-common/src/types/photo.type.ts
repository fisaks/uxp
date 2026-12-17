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
    /** Tags on it, by name. */
    tags: PhotoTag[];
    /** Albums it is in, by name. */
    albums: PhotoTag[];
};

export type PhotoTag = { id: number; name: string };

/** A tag and how many photos carry it. */
export type TagCount = PhotoTag & { count: number };

export type AddTagRequest = { name: string };
export type UntagPhotosRequest = { photoIds: number[] };
export type AddTagToPhotosRequest = { photoIds: number[]; names: string[] };

export type TagIdParams = { id: number };
export type PhotoTagParams = { id: number; tagId: number };

export type SetFavoriteRequest = { favorite: boolean };
export type SetFavoritesRequest = { photoIds: number[]; favorite: boolean };

/** An empty text clears the caption. */
export type SetCaptionRequest = { caption: string };
