/** A subtitle that can be downloaded, as the search of OpenSubtitles lists it. The flags are what the user judges it by. */
export type SubtitleCandidate = {
    fileId: number;
    /** Three letters, as the files of the library are named. */
    language: string;
    release: string;
    /** 0 when the uploader did not say. */
    fps: number;
    downloads: number;
    rating: number;
    hearingImpaired: boolean;
    machineTranslated: boolean;
    trusted: boolean;
    /** How many CDs the subtitle is split over. Each file covers one part of the film. 1 for a whole film. */
    discs: number;
};

/** A candidate as the search ranks it for one item. */
export type RankedSubtitleCandidate = SubtitleCandidate & {
    /** What the ranking gave it, in millions; the list is in this order, highest first. */
    score: number;
    /** Whether the release text names the cut of the video: true for the same cut, false for another, missing when it names none or the film has one edition. */
    sameCut?: boolean;
    /** The running time the release text gives, in seconds, and whether it is within reach of the video's. Missing when it gives none. */
    runtime?: { seconds: number; fits: boolean };
    /** True when the user removed this file from the item as a bad fit. It is never the best match, and can still be picked by hand. */
    rejected?: boolean;
    /** Set when this file was downloaded for the item and did not fit the video (its entry is on the queue page as needs-attention), with the fit it got, 0..1. It is never the best match, and can still be picked by hand. */
    tried?: { score: number };
};

/** What a search found, and which of it VID would take for "best match" (the same pick a bulk request makes). Missing when there is nothing. */
export type SubtitleSearchResult = {
    candidates: RankedSubtitleCandidate[];
    bestFileId?: number;
};

/**
 * Where a download is. `waiting-for-quota` resumes by itself when the quota is reset. `not-found` and `needs-attention` (the subtitle could
 * not be fitted to the video, so it was not saved) are tried again only when the user says so.
 */
export type SubtitleDownloadState =
    | "queued"
    | "searching"
    | "downloading"
    | "done"
    | "not-found"
    | "failed"
    | "waiting-for-quota"
    | "needs-attention";

export type SubtitleDownload = {
    id: string;
    /** The item of the library, a film or an episode. */
    item: string;
    /** What the queue page calls it: "Babylon 5 S02E01". */
    label: string;
    /** Three letters. */
    language: string;
    /** The subtitle the user chose. Missing for a bulk entry: the worker picks one. */
    fileId?: number;
    state: SubtitleDownloadState;
    error?: string;
    /** How well the times of the subtitle fit the video once it was retimed, 0..1. Set once the subtitle has been downloaded. */
    score?: number;
    /** The retiming that was applied, `t' = stretch * t + offset`: the factor, and the seconds added. Set together with `score`. */
    stretch?: number;
    offset?: number;
    /** When a `waiting-for-quota` download is tried again. Epoch milliseconds. */
    resumesAt?: number;
    /** Epoch milliseconds. */
    createdAt: number;
};

export type SubtitleDownloadsState = {
    /** False when there is no OpenSubtitles account configured: nothing can be queued. */
    enabled: boolean;
    /** Downloads left today, as the last download or check said. */
    remaining?: number;
    downloads: SubtitleDownload[];
};

/** Why a request about subtitles is refused. The UI maps it to text. */
export type SubtitleRefusal =
    | "notConfigured"
    | "noTmdbMatch"
    | "alreadyHas"
    | "alreadyQueued"
    | "unknownLanguage"
    | "notRetryable"
    | "noSubtitle"
    | "badRetime"
    | "notDownloaded"
    | "badEdit";

export type SubtitleSearchParams = { item: string; language: string };

export type SubtitleQueueEntry = { item: string; language: string; fileId?: number };

export type SubtitleQueueParams = { entries: SubtitleQueueEntry[] };

export type SubtitleDownloadParams = { id: string };

/** What a queue request did: how many entries were queued, and which were left out and why (a bulk request skips what has the subtitle or is queued already). */
export type SubtitleQueueResult = {
    queued: number;
    refused: Array<SubtitleQueueEntry & { reason: SubtitleRefusal }>;
};

/** Removes the subtitle of a language that was downloaded, and remembers its file as a bad fit for the item. */
export type SubtitleRemoveParams = { item: string; language: string };

export type SubtitleLinesParams = { item: string; language: string };

/** Asks for every line of a subtitle, as it is in the file. */
export type SubtitleCuesParams = { item: string; language: string };

/** One line of a subtitle file. `index` is its place in the file, which an edit names it by. */
export type SubtitleCue = SubtitleLine & { index: number };

/** New texts for lines of a subtitle, named by their index in the file. The times stay. */
export type SubtitleEditParams = { item: string; language: string; edits: Array<{ index: number; text: string }> };

/** One line of a subtitle with the time it is shown, in seconds. */
export type SubtitleLine = { start: number; end: number; text: string };

/** The first and the last few lines of a subtitle, in time order. Its timing is judged and fixed by one line at each end, and the first lines are often credits, so the viewer can step to another. */
export type SubtitleLines = { first: SubtitleLine[]; last: SubtitleLine[] };

/**
 * Moves the lines of a subtitle in time. `firstFrom` is when the first line is shown in the file now and `firstTo` when it should be, in
 * seconds of the video. With the last line too, the subtitle is also stretched so that both lines land where they should.
 */
export type SubtitleRetimeParams = {
    item: string;
    language: string;
    firstFrom: number;
    firstTo: number;
    lastFrom?: number;
    lastTo?: number;
};
