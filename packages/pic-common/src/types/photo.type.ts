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
    /** The timeline day it is on (`YYYY-MM-DD`), so the viewer can find its place after a reload. */
    day: string;
    cameraModel: string | null;
    width: number | null;
    height: number | null;
    /** Degrees clockwise (0, 90, 180, 270) the user turned the photo; the sizes above include it. */
    rotation: number;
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

/** A tag with its photo count and a cover (the first photo by date) for the tag list tile. */
export type TagCount = PhotoTag & { count: number; cover: { id: number; sha256: string } };

export type AddTagRequest = { name: string };
export type UntagPhotosRequest = { photoIds: number[] };
export type AddTagToPhotosRequest = { photoIds: number[]; names: string[] };

export type RenameTagRequest = { name: string };
export type MergeTagRequest = { targetId: number };

export type TagIdParams = { id: number };
export type PhotoTagParams = { id: number; tagId: number };

export type SetFavoriteRequest = { favorite: boolean };
export type SetFavoritesRequest = { photoIds: number[]; favorite: boolean };

/** An empty text clears the caption. */
export type SetCaptionRequest = { caption: string };
