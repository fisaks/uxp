/** What the VID server reports about itself. */
export type VidStatus = {
    /** The folder with the videos exists and can be read. */
    mediaRootAvailable: boolean;
    /** The search index is set up, so the search endpoint answers. */
    searchAvailable: boolean;
};

/** Whether the media folders are being scanned, so the lists may be out of date. */
export type LibraryState = {
    scanning: boolean;
};

/** Free and total space of the disk that holds a folder. */
export type DiskSpace = {
    /** What the folder is for. */
    id: "media" | "data" | "scratch";
    /** The folder is readable and the disk answered. When false, the sizes are 0. */
    available: boolean;
    freeBytes: number;
    totalBytes: number;
};

/** The audio copies on disk. */
export type AudioCacheUsage = {
    usedBytes: number;
    /** The size the cleanup keeps the copies under. */
    limitBytes: number;
};

/** What the VID server reports about its disks, tools and library, for the System page and the health indicator. */
export type VidSystemStatus = {
    /** Media disk first; data and scratch only when they are set and on their own folder. */
    disks: DiskSpace[];
    audioCache: AudioCacheUsage;
    /** What deleted and replaced files take in the trash folders. */
    trashBytes: number;
    ffmpegAvailable: boolean;
    ffprobeAvailable: boolean;
    tmdbConfigured: boolean;
    searchAvailable: boolean;
    library: { movies: number; kids: number; tv: number; homeVideos: number };
    /** When the server started, as epoch milliseconds. */
    startedAt: number;
};
