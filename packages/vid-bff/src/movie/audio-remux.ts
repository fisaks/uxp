import { AppLogger } from "@uxp/bff-common";
import { MovieCopyState } from "@vid/common";
import { spawn } from "child_process";
import { mkdir, open, readdir, rename, rm, stat, utimes } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { homeVideoConfig } from "../home-video/home-video.config";
import { VideoServerWebSocketManager } from "../ws/VideoServerWebSocketManager";

const REMUX_DIR = path.join(homeVideoConfig.cacheDir, "audio-remux");

/** A copy nobody has played for this long is removed: 30 days (2 592 000 s, 2 592 000 000 ms). */
const REMUX_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
/** The copies together may take this much; the least recently played go first when it is more: 500 GB. */
const REMUX_MAX_BYTES = 500 * 1000 ** 3;
/** A copy played this recently is kept even over the limit, so one being watched is not removed under the player: 6 hours (21 600 s, 21 600 000 ms). */
const REMUX_IN_USE_MS = 6 * 60 * 60 * 1000;
/** How often the cache is looked through: 3 hours (10 800 s, 10 800 000 ms). */
const REMUX_SWEEP_INTERVAL_MS = 3 * 60 * 60 * 1000;

type Job = { done: Promise<string>; partial: string; state: MovieCopyState };

/** The remuxes being made, by file name, so two requests for the same one wait for one ffmpeg. */
const running = new Map<string, Job>();
/** The copies that failed, until the same one is asked for again, so a page that asks later still sees that it failed. */
const failed = new Map<string, MovieCopyState>();
/** The end of the line of the prepared copies, which are made one at a time as two at once on one disk make both slow. */
let queueEnd: Promise<unknown> = Promise.resolve();

const exists = (file: string) =>
    stat(file).then(
        () => true,
        () => false
    );

const publish = (state: MovieCopyState) => VideoServerWebSocketManager.getInstance().broadcast({ action: "movie_copy_state", success: true, payload: state });

/** Runs ffmpeg. `onProgress` gets how much of `durationSeconds` is done, 0 to 100, as ffmpeg writes its progress. */
const runFfmpeg = (args: string[], onProgress?: (percent: number) => void, durationSeconds?: number) =>
    new Promise<void>((resolve, reject) => {
        const progress = onProgress && durationSeconds ? ["-progress", "pipe:1", "-nostats"] : [];
        const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...progress, ...args], { stdio: ["ignore", progress.length ? "pipe" : "ignore", "pipe"] });
        let stderr = "";
        child.stderr?.on("data", (chunk) => (stderr += chunk));
        if (onProgress && durationSeconds) {
            let buffered = "";
            child.stdout?.on("data", (chunk) => {
                buffered += chunk;
                const lines = buffered.split("\n");
                buffered = lines.pop() ?? "";
                for (const line of lines) {
                    // out_time_us is in microseconds; it is N/A before the first frame.
                    const match = /^out_time_us=(\d+)$/.exec(line);
                    if (match) {
                        onProgress(Math.min(100, Math.floor((Number(match[1]) / 1_000_000 / durationSeconds) * 100)));
                    }
                }
            });
        }
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-2000)}`))));
    });

const remux = async (source: string, track: number, stereo: boolean, target: string, report: (status: "copying" | "indexing", percent?: number) => void, durationSeconds?: number): Promise<string> => {
    await mkdir(REMUX_DIR, { recursive: true });
    const partial = `${target}.partial.mp4`;
    const indexed = `${target}.indexed.mp4`;
    try {
        // Only the first video and the one audio track. A browser plays the first audio track of a file and cannot switch.
        // No chapters either: the mp4 muxer would write them as a text track, which a browser can stall on.
        // The track is copied as it is, or for a device that cannot play surround sound encoded again as stereo.
        const audio = stereo ? ["-c:v", "copy", "-c:a", "aac", "-ac", "2", "-b:a", "160k"] : ["-c", "copy"];
        // Fragmented, so the start of the file can be played while ffmpeg is still writing the rest.
        const fragments = "frag_keyframe+empty_moov+delay_moov+default_base_moof";
        report("copying", durationSeconds ? 0 : undefined);
        await runFfmpeg(["-i", source, "-map", "0:v:0", "-map", `0:a:${track}`, "-map_chapters", "-1", ...audio, "-movflags", fragments, partial], (percent) => report("copying", percent), durationSeconds);
        // A browser seeks in a fragmented file only with an index (sidx) at the start; without it Chrome loops on small range requests.
        // The index cannot be written while the file grows, so a quick copy of the finished file adds it. The growing file stays for the streams reading it.
        report("indexing", durationSeconds ? 0 : undefined);
        await runFfmpeg(["-i", partial, "-c", "copy", "-movflags", "frag_keyframe+empty_moov+delay_moov+default_base_moof+global_sidx", indexed], (percent) => report("indexing", percent), durationSeconds);
        await rename(indexed, target);
        await rm(partial, { force: true });
        return target;
    } catch (error) {
        await rm(partial, { force: true });
        await rm(indexed, { force: true });
        AppLogger.error(undefined, { message: `[Audio] Could not make the ${stereo ? "stereo " : ""}file with audio track ${track} of ${source}`, error });
        throw error;
    }
};

/** The write time of a copy is when it was last played, which the cleanup goes by. */
const markPlayed = (file: string) => {
    const now = new Date();
    return utimes(file, now, now).catch(() => undefined);
};

const fileName = (id: string, track: number, sourceSize: number, stereo: boolean) => `${id}.${track}.${sourceSize}${stereo ? ".st" : ""}.mp4`;

/** True when the copy of an audio track is made, so it is streamed as a file that can be seeked. */
export const audioTrackReady = (id: string, track: number, sourceSize: number, stereo = false): Promise<boolean> =>
    exists(path.join(REMUX_DIR, fileName(id, track, sourceSize, stereo)));

type StartOptions = {
    /** Waits for the copies made before it, instead of starting at once. For copies made ahead, not for one somebody waits to play. */
    queue?: boolean;
    /** The length of the film, for the progress. */
    durationSeconds?: number;
};

const start = (source: string, id: string, track: number, sourceSize: number, stereo: boolean, { queue = false, durationSeconds }: StartOptions = {}) => {
    const name = fileName(id, track, sourceSize, stereo);
    const target = path.join(REMUX_DIR, name);
    const pending = running.get(name);
    if (pending) {
        return { target, cached: false, ...pending };
    }
    const partial = `${target}.partial.mp4`;
    const state: MovieCopyState = { id, audio: track, stereo, status: queue ? "queued" : "copying" };
    const update = (status: MovieCopyState["status"], percent?: number) => {
        // Only a change that shows is sent: a new status, or a new whole percent.
        if (state.status !== status || state.percent !== percent) {
            Object.assign(state, { status, percent });
            publish({ ...state });
        }
    };
    failed.delete(name);
    const run = () => exists(target).then((cached) => (cached ? markPlayed(target).then(() => target) : remux(source, track, stereo, target, update, durationSeconds)));
    const done = (queue ? queueEnd.then(run, run) : run())
        .then(
            (file) => {
                update("done", undefined);
                return file;
            },
            (error) => {
                failed.set(name, { ...state, status: "failed", percent: undefined });
                publish({ ...state, status: "failed", percent: undefined });
                throw error;
            }
        )
        .finally(() => running.delete(name));
    if (queue) {
        queueEnd = done.catch(() => undefined);
    }
    publish({ ...state });
    const job: Job = { done, partial, state };
    running.set(name, job);
    return { target, cached: false, ...job };
};

/**
 * Starts making the copy of an audio track ahead, after the ones asked for before it, and returns at once. The same copy asked for twice is
 * one job. `update` messages follow on every connection as `movie_copy_state`.
 */
export const prepareAudioCopy = (source: string, id: string, track: number, sourceSize: number, stereo: boolean, durationSeconds?: number): void => {
    start(source, id, track, sourceSize, stereo, { queue: true, durationSeconds }).done.catch(() => undefined);
};

/** Where the copy stands: being made, failed, made, or none of that. */
export const audioCopyState = async (id: string, track: number, sourceSize: number, stereo: boolean): Promise<MovieCopyState> => {
    const name = fileName(id, track, sourceSize, stereo);
    const base = { id, audio: track, stereo };
    const job = running.get(name);
    if (job) {
        return { ...job.state };
    }
    return failed.get(name) ?? { ...base, status: (await exists(path.join(REMUX_DIR, name))) ? "done" : "idle" };
};

/**
 * The file to stream for an audio track of a video: a copy of the video with only that track, made the first time and then kept.
 * With `stereo` the track is made stereo, for a device that cannot play surround sound; only ask for it for a track with more than two channels.
 * The size of the source is in the name, so a changed file makes a new copy. The old ones are removed by the cleanup when nobody plays them.
 */
export const audioTrackFile = (source: string, id: string, track: number, sourceSize: number, stereo = false): Promise<string> =>
    start(source, id, track, sourceSize, stereo).done;

/** The bytes of the file ffmpeg is writing, from the start, until ffmpeg is done and all of it is read. */
const tail = (partial: string, done: Promise<string>): Readable => {
    async function* read() {
        let finished = false;
        let failure: unknown;
        done.then(() => (finished = true), (error) => ((finished = true), (failure = error)));
        const handle = await open(partial, "r").catch(() => undefined);
        if (!handle) {
            return;
        }
        try {
            const buffer = Buffer.alloc(256 * 1024);
            let position = 0;
            for (;;) {
                const wasFinished = finished;
                const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
                if (bytesRead > 0) {
                    position += bytesRead;
                    yield Buffer.from(buffer.subarray(0, bytesRead));
                } else if (wasFinished) {
                    if (failure) {
                        throw failure;
                    }
                    return;
                } else {
                    await new Promise((resolve) => setTimeout(resolve, 100));
                }
            }
        } finally {
            await handle.close();
        }
    }
    return Readable.from(read());
};

/**
 * Like `audioTrackFile`, but for a copy that is not made yet it gives a stream of the file as it is written, so playback can start at once.
 * The copy is finished even if the stream is dropped.
 */
export const audioTrackFileOrTail = async (
    source: string,
    id: string,
    track: number,
    sourceSize: number,
    stereo = false
): Promise<{ file: string } | { stream: Readable }> => {
    const { target, partial, done } = start(source, id, track, sourceSize, stereo);
    if (await exists(target)) {
        return { file: target };
    }
    done.catch(() => undefined);
    // Give ffmpeg a moment to write the header; a failure at once (bad track) is then a normal error.
    for (let i = 0; i < 50 && !(await exists(partial)); i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return { stream: tail(partial, done) };
};

/**
 * Removes what the cache does not need: leftovers of a failed copy, copies not played for `REMUX_IDLE_MS`, and then the least recently
 * played copies while the rest is over `REMUX_MAX_BYTES`. A copy of a film that is gone or re-converted is never played, so it goes with the idle ones.
 */
const sweep = async (): Promise<void> => {
    try {
        const now = Date.now();
        const files: { file: string; size: number; playedAt: number }[] = [];
        for (const name of await readdir(REMUX_DIR).catch(() => [])) {
            const file = path.join(REMUX_DIR, name);
            const info = await stat(file).catch(() => undefined);
            if (!info) {
                continue;
            }
            const unfinished = name.endsWith(".partial.mp4") || name.endsWith(".indexed.mp4");
            if (unfinished) {
                // One being made is written to all the time, so only an old one is a leftover.
                if (now - info.mtimeMs > REMUX_IN_USE_MS && ![...running.values()].some((job) => job.partial === file)) {
                    await rm(file, { force: true });
                }
                continue;
            }
            files.push({ file, size: info.size, playedAt: info.mtimeMs });
        }
        let total = files.reduce((sum, { size }) => sum + size, 0);
        for (const { file, size, playedAt } of files.sort((a, b) => a.playedAt - b.playedAt)) {
            if (now - playedAt < REMUX_IN_USE_MS) {
                break;
            }
            const idle = now - playedAt > REMUX_IDLE_MS;
            if (!idle && total <= REMUX_MAX_BYTES) {
                break;
            }
            AppLogger.info(undefined, { message: `[Audio] Removing the copy ${path.basename(file)} (${idle ? "not played for a long time" : "cache over the limit"})` });
            await rm(file, { force: true });
            total -= size;
        }
    } catch (error) {
        AppLogger.warn(undefined, { message: "[Audio] Could not clean the audio copies", error });
    }
};

/** Cleans the cache now and then every `REMUX_SWEEP_INTERVAL_MS`. */
export const startAudioCacheCleanup = (): void => {
    void sweep();
    setInterval(() => void sweep(), REMUX_SWEEP_INTERVAL_MS).unref();
};
