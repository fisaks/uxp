/** A home video clip in the home video folder. */
export type HomeVideoClip = {
    /** Names the clip in the API: 16 hex characters made from its file path. */
    id: string;
    /** The path of the file, relative to the home video folder. */
    file: string;
    durationSeconds: number;
    width: number;
    height: number;
    sizeBytes: number;
    /** A full ISO date (YYYY-MM-DD), or null when the clip has none. */
    date: string | null;
    title: string;
    description: string;
    people: string[];
    tags: string[];
    /** Who uploaded the clip, from the login at the time. null for a clip that was in the folder already; only uploaded clips can be deleted. */
    uploadedBy: string | null;
    /** What the phone called the file when it was uploaded. null for a clip that was in the folder already. */
    originalName: string | null;
    /** When the clip was uploaded, as an ISO date and time (UTC). null for a clip that was in the folder already. */
    uploadedAt: string | null;
    /** Where in the clip the poster frame is taken, in seconds. null when the user has not chosen one: the poster is then taken at 10 % of the clip. */
    posterSec: number | null;
    /** The places the users have marked in the clip, in the order of the clip. Shared by everyone. */
    bookmarks: HomeVideoBookmark[];
    /** Where the chapters of the file start, in whole seconds, without the very short ones. Empty when the file has no chapters. */
    chapters: number[];
};

/** A named place in a clip. */
export type HomeVideoBookmark = {
    id: string;
    /** Where in the clip, in seconds. */
    sec: number;
    name: string;
};

/** A new bookmark. Without a name the place in the clip is the name. */
export type HomeVideoBookmarkAdd = {
    sec: number;
    name?: string;
};

export type HomeVideoBookmarkRename = {
    name: string;
};

export type HomeVideoBookmarkParams = {
    id: string;
    bookmarkId: string;
};

/** Asks for a new poster frame. `sec` is where in the clip to take it; without it the server picks a random place. */
export type HomeVideoFrameQuery = {
    /** The second of the clip, whole seconds. */
    sec: number;
};

export type HomeVideoPosterRequest = {
    sec?: number;
};

/** The fields of a clip that can be edited. Only the fields that are present change. */
export type HomeVideoClipUpdate = {
    date?: string | null;
    title?: string;
    description?: string;
    people?: string[];
    tags?: string[];
};

export type HomeVideoClipParams = {
    id: string;
};

/** The people and tags that are used on the clips, most used first, for autocomplete. */
export type HomeVideoLabels = {
    people: string[];
    tags: string[];
};

/** Where a stream can be fetched without the login cookie, for a limited time. */
export type HomeVideoStreamLink = {
    /** Path on the BFF API, with the signature in the query. A Chromecast needs it made absolute with the address of this host. */
    path: string;
    expiresAt: string;
};

/** Where a clip is played. Switching target hands over the position. */
export type PlaybackTarget = { kind: "browser" } | { kind: "cast"; deviceId: string };

export type HomeVideoStreamQuery = {
    exp: number;
    sig: string;
};

export type HomeVideoSearchQuery = {
    q: string;
};

/** The ids of the clips that match the words, best match first. */
export type HomeVideoSearchResult = {
    ids: string[];
};

/** The document of a clip in the search index. */
export type HomeVideoSearchDoc = {
    id: string;
    title: string;
    description: string;
    people: string[];
    tags: string[];
    /** The ISO date, so a search for 2009-03 or 2009 finds the clips of that time. */
    date: string;
    year: string;
    /** Who uploaded the clip, and what the phone called the file; empty for a clip that was in the folder already. */
    uploadedBy: string;
    originalName: string;
    /** The ISO date of the upload, so a search for 2026-11 finds what was uploaded then. */
    uploadedAt: string;
};

/** Name of the Meilisearch index of the home videos. */
export const HOME_VIDEO_SEARCH_INDEX = "vid_home_videos";
