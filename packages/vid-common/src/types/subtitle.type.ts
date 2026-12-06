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
};

/** What a search found, and which of it VID would take for "best match" (the same pick a bulk request makes). Missing when there is nothing. */
export type SubtitleSearchResult = {
    candidates: SubtitleCandidate[];
    bestFileId?: number;
};

/**
 * Where a download is. `waiting-for-quota` resumes by itself when the quota is reset. `not-found` and `needs-attention` (the subtitle could
 * not be fitted to the video, so it was not saved) are tried again only when the user says so.
 */
export type SubtitleDownloadState = "queued" | "searching" | "downloading" | "done" | "not-found" | "failed" | "waiting-for-quota" | "needs-attention";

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
export type SubtitleRefusal = "notConfigured" | "noTmdbMatch" | "alreadyHas" | "alreadyQueued" | "unknownLanguage" | "notRetryable";

export type SubtitleSearchParams = { item: string; language: string };

export type SubtitleQueueEntry = { item: string; language: string; fileId?: number };

export type SubtitleQueueParams = { entries: SubtitleQueueEntry[] };

export type SubtitleDownloadParams = { id: string };

/** What a queue request did: how many entries were queued, and which were left out and why (a bulk request skips what has the subtitle or is queued already). */
export type SubtitleQueueResult = {
    queued: number;
    refused: Array<SubtitleQueueEntry & { reason: SubtitleRefusal }>;
};
