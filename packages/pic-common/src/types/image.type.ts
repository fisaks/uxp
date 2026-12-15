/** The sizes a photo is shown in. The original is only sent on request (zoom, download). */
export type PhotoImageSize = "thumb" | "preview";

export type PhotoIdParams = { id: number };
export type PhotoImageParams = PhotoIdParams & { size: PhotoImageSize };
