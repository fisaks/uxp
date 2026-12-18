/** The sizes a photo is shown in. `full` is the original size with the turn the user gave: for zoom, and only made for a turned photo (an unturned one sends the original). */
export type PhotoImageSize = "thumb" | "preview" | "full";

export type PhotoIdParams = { id: number };
export type PhotoImageParams = PhotoIdParams & { size: PhotoImageSize };
