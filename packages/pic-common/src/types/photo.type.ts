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
    /** How many red-eye fixes the photo has. */
    redEyeCount: number;
    adjust: AdjustSettings | null;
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

/**
 * How the user adjusted the look of a photo. Every value is a whole number and a missing one is 0 (no change); the file is never changed.
 * brightness lifts (+) or lowers (-) the tones, the shadows most; contrast, warmth (+ warmer, - cooler) and sharpness (0 to 100, for a slightly soft photo).
 */
export type AdjustSettings = { brightness?: number; contrast?: number; warmth?: number; sharpness?: number };

/** Answer of a saved adjustment: the photo's new image version (`?v=` of its images), so the viewer can show the real image at once. */
export type AdjustResult = { version: string };

/** Why a request for a photo cannot be done (`params.reason` of the error). */
export type PhotoRefusal = "NO_RED_EYE";

/**
 * One red-eye fix, in the photo as the EXIF orientation shows it (before the turn the user gave), so a turn does not move it.
 * x and y are fractions of the width and height, r is a fraction of the long side.
 */
export type RedEyeSpot = {
    x: number;
    y: number;
    r: number;
    /** How strong the fix is, see RedEyeStrength; missing = 0 (normal). */
    s?: number;
    /** A circle of the size the user chose (not one found from the red): everything warm inside it is darkened, for an eye whose pupil is not clearly red. */
    m?: true;
};

/** How strongly a red eye is fixed: -2 (very gentle) to 2 (strongest), 0 is normal. A stronger fix also takes pinker pixels and a bigger margin. */
export type RedEyeStrength = -2 | -1 | 0 | 1 | 2;

/**
 * A tap on a red eye, in the photo as shown (x and y are fractions of the shown width and height). The server finds the red area around
 * the tap and its size. With `r` (a fraction of the long side) the circle is the size the user chose and there is no search.
 */
export type RedEyeRequest = { x: number; y: number; r?: number; strength?: RedEyeStrength };
