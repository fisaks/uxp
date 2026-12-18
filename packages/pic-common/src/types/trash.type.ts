import { TimelinePhoto } from "./timeline.type";

/** Moves photos to the Trash, brings them back, or deletes them for good. */
export type PhotoIdsRequest = { photoIds: number[] };

/** Turns photos: 90 clockwise, -90 anticlockwise, 180 half a turn. It adds to the turn they already have. */
export type RotatePhotosRequest = PhotoIdsRequest & { angle: 90 | -90 | 180 };

/** A photo in the Trash. `deletedAt` is an ISO time with the zone offset; the Trash page works out the days left from it and `retentionDays`. */
export type TrashPhoto = TimelinePhoto & { deletedAt: string; size: number };

/** The Trash: newest deleted first. `retentionDays` is how long a photo stays before it is deleted for good (0 = never, the clean-up is off). */
export type TrashContent = { retentionDays: number; photos: TrashPhoto[] };

/** How many of some photos are in an album, have a tag, or are the favorite of any user: asked before they go to the Trash. */
export type TrashImpact = { inAlbum: number; tagged: number; favorite: number };
