import { VidSystemStatus, DiskSpace } from "@vid/common";
import { execFile } from "child_process";
import { statfs } from "fs/promises";
import { promisify } from "util";
import { homeVideoConfig } from "../home-video/home-video.config";
import { homeVideoService } from "../home-video/home-video.service";
import { audioCacheUsage } from "../movie/audio-remux";
import { movieConfig } from "../movie/movie.config";
import { movieService } from "../movie/movie.service";
import { trashSize } from "./trash";

const execFileAsync = promisify(execFile);
const startedAt = Date.now();
/** The tool check spawns two processes and the answer hardly changes: 5 minutes. */
const SLOW_CACHE_MS = 5 * 60 * 1000;

const diskSpace = async (id: DiskSpace["id"], folder: string): Promise<DiskSpace> => {
    try {
        const info = await statfs(folder);
        return { id, available: true, freeBytes: info.bavail * info.bsize, totalBytes: info.blocks * info.bsize };
    } catch {
        return { id, available: false, freeBytes: 0, totalBytes: 0 };
    }
};

const toolWorks = (tool: string): Promise<boolean> =>
    execFileAsync(tool, ["-version"]).then(
        () => true,
        () => false
    );

const slow = async (): Promise<{ ffmpegAvailable: boolean; ffprobeAvailable: boolean }> => {
    const [ffmpegAvailable, ffprobeAvailable] = await Promise.all([toolWorks("ffmpeg"), toolWorks("ffprobe")]);
    return { ffmpegAvailable, ffprobeAvailable };
};

let slowCache: { at: number; value: Promise<Awaited<ReturnType<typeof slow>>> } | undefined;
const slowPart = () => {
    if (!slowCache || Date.now() - slowCache.at > SLOW_CACHE_MS) {
        slowCache = { at: Date.now(), value: slow() };
    }
    return slowCache.value;
};

export const getSystemStatus = async (): Promise<VidSystemStatus> => {
    const mediaRoot = process.env.VID_MEDIA_ROOT;
    const scratch = process.env.VID_SCRATCH_DIR;
    const disks = await Promise.all([
        diskSpace("media", mediaRoot ?? "/nonexistent"),
        diskSpace("data", homeVideoConfig.cacheDir),
        ...(scratch ? [diskSpace("scratch", scratch)] : []),
    ]);
    const [audioCache, slowValues, trashBytes] = await Promise.all([audioCacheUsage(), slowPart(), trashSize()]);
    return {
        disks,
        audioCache,
        trashBytes,
        ...slowValues,
        tmdbConfigured: !!movieConfig.tmdbToken,
        searchAvailable: homeVideoService.search.available,
        library: {
            movies: movieService.list("movies").length,
            kids: movieService.list("kids").length,
            tv: movieService.list("tv").length,
            homeVideos: homeVideoService.list().length,
        },
        startedAt,
    };
};
