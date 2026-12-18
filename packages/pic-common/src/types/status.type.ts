/** What the photo server tells about itself: is the folder with the photos there, and how the Trash is doing. */
export type PicStatus = {
    mediaRootAvailable: boolean;
    /** How many photos have a guessed date (file time) and wait for a real one. */
    guessedCount: number;
    trash: PicTrashStatus;
};

/**
 * The Trash for the health check. `oldestDeletedAt` is an ISO time (null when empty). `retentionDays` 0 means the daily clean-up is off.
 * `purgeError` is the message of the last clean-up that failed, null when the last one worked (or none has run).
 * The warn limits are the size and number of photos above which the Trash is reported as too full.
 */
export type PicTrashStatus = {
    count: number;
    bytes: number;
    oldestDeletedAt: string | null;
    retentionDays: number;
    warnCount: number;
    warnBytes: number;
    purgeError: string | null;
};
