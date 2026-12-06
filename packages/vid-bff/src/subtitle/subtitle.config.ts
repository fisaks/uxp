import path from "path";

const dataDir = process.env.VID_DATA_DIR || undefined;

export const subtitleConfig = {
    /** The OpenSubtitles account. Without all three nothing is downloaded. */
    apiKey: process.env.VID_OPENSUBTITLES_API_KEY || undefined,
    username: process.env.VID_OPENSUBTITLES_USER || undefined,
    password: process.env.VID_OPENSUBTITLES_PASSWORD || undefined,
    /** The download queue. Without VID_DATA_DIR it is kept in memory only. */
    file: dataDir ? path.join(dataDir, "subtitle-downloads.json") : undefined,
    /** The downloaded files as they came, by file id, so that trying a download again costs no quota. Without VID_DATA_DIR nothing is kept. */
    cacheDir: dataDir ? path.join(dataDir, "subtitle-cache") : undefined,
};
