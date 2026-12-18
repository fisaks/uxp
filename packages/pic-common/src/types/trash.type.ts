import { TimelinePhoto } from "./timeline.type";

/** Moves photos to the Trash, brings them back, or deletes them for good. */
export type PhotoIdsRequest = { photoIds: number[] };

/** A photo in the Trash. `deletedAt` is an ISO time with the zone offset; the Trash page works out the days left from it and `retentionDays`. */
export type TrashPhoto = TimelinePhoto & { deletedAt: string; size: number };

/** The Trash: newest deleted first. `retentionDays` is how long a photo stays before it is deleted for good (0 = never, the clean-up is off). */
export type TrashContent = { retentionDays: number; photos: TrashPhoto[] };
