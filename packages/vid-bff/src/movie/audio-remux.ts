import { AppLogger } from "@uxp/bff-common";
import { MovieCopyState } from "@vid/common";
import { spawn } from "child_process";
import { copyFile, mkdir, open, readdir, rename, rm, stat, utimes } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { homeVideoConfig } from "../home-video/home-video.config";
import { VideoServerWebSocketManager } from "../ws/VideoServerWebSocketManager";

const REMUX_DIR = path.join(homeVideoConfig.cacheDir, "audio-remux");
/**
 * Where the growing file of a copy is written, when `VID_SCRATCH_DIR` is set: a disk other than the one with the library and the copies, so the
 * copy reads the film from one disk and writes to another, and the index pass reads the scratch disk and writes the finished file to the copies.
 * Without it the growing file is beside the finished one.
 */
const SCRATCH_DIR = process.env.VID_SCRATCH_DIR ? path.join(process.env.VID_SCRATCH_DIR, "audio-remux") : REMUX_DIR;

/** The growing file of a copy, which the streams of the first play read. */
const partialPath = (target: string) => path.join(SCRATCH_DIR, `${path.basename(target)}.partial.mp4`);

/** A copy nobody has played for this long is removed: 30 days (2 592 000 s, 2 592 000 000 ms). */
const REMUX_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
/** The copies together may take this much; the least recently played go first when it is more: 500 GB. */
const REMUX_MAX_BYTES = 500 * 1000 ** 3;
/** A copy played this recently is kept even over the limit, so one being watched is not removed under the player: 6 hours (21 600 s, 21 600 000 ms). */
const REMUX_IN_USE_MS = 6 * 60 * 60 * 1000;
/** How often the cache is looked through: 3 hours (10 800 s, 10 800 000 ms). */
const REMUX_SWEEP_INTERVAL_MS = 3 * 60 * 60 * 1000;

type Job = {
    done: Promise<string>;
    partial: string;
    state: MovieCopyState;
    /** Starts a queued copy now, beside the one that is being made. Nothing happens for one that is started. */
    promote: () => void;
    /** Drops a queued copy, or stops the ffmpeg of one being made and removes what it wrote. The copy then ends as `idle`, not as `failed`. */
    cancel: () => void;
    /** How many streams and casts wait for or read this copy now; a copy with users is not cancelled under them. Change it with `useJob`. */
    users: number;
};

/** Counts a stream or cast as a user of the job until the returned function is called, and tells the connections when the copy starts or stops being played. */
const useJob = (job: Job): (() => void) => {
    const set = (playing: boolean) => {
        if (!!job.state.playing !== playing) {
            job.state.playing = playing || undefined;
            publish({ ...job.state });
        }
    };
    job.users++;
    set(true);
    let released = false;
    return () => {
        if (!released) {
            released = true;
            job.users--;
            set(job.users > 0);
        }
    };
};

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

/** Runs ffmpeg. `onProgress` gets how much of `durationSeconds` is done, 0 to 100, as ffmpeg writes its progress. Aborting `signal` stops ffmpeg, and this fails. */
const runFfmpeg = (args: string[], signal: AbortSignal, onProgress?: (percent: number) => void, durationSeconds?: number) =>
    new Promise<void>((resolve, reject) => {
        const progress = onProgress && durationSeconds ? ["-progress", "pipe:1", "-nostats"] : [];
        const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...progress, ...args], { stdio: ["ignore", progress.length ? "pipe" : "ignore", "pipe"], signal });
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
        // An abort ends with `close` below, when ffmpeg is gone and no longer writes.
        child.on("error", (error) => (error.name === "AbortError" ? undefined : reject(error)));
        child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-2000)}`))));
    });

const remux = async (source: string, track: number, stereo: boolean, target: string, signal: AbortSignal, report: (status: "copying" | "indexing", percent?: number) => void, durationSeconds?: number): Promise<string> => {
    await mkdir(REMUX_DIR, { recursive: true });
    await mkdir(SCRATCH_DIR, { recursive: true });
    const partial = partialPath(target);
    // The index pass shifts the whole file to make room for the index, so it is written on the scratch disk too and then moved to the copies.
    const indexed = path.join(SCRATCH_DIR, `${path.basename(target)}.indexed.mp4`);
    const moving = `${target}.indexed.mp4`;
    try {
        // Only the first video and the one audio track. A browser plays the first audio track of a file and cannot switch.
        // No chapters either: the mp4 muxer would write them as a text track, which a browser can stall on.
        // The track is copied as it is, or for a device that cannot play surround sound encoded again as stereo.
        const audio = stereo ? ["-c:v", "copy", "-c:a", "aac", "-ac", "2", "-b:a", "160k"] : ["-c", "copy"];
        // Fragmented, so the start of the file can be played while ffmpeg is still writing the rest.
        const fragments = "frag_keyframe+empty_moov+delay_moov+default_base_moof";
        // The shown progress is split over the steps: the copy, the index pass, and with a scratch disk the move to the copies.
        // Without a scratch disk the index pass is written to the copies and there is no move.
        const moves = indexed !== moving;
        const copyEnd = 45;
        const indexEnd = moves ? 70 : 100;
        const share = (from: number, to: number, percent: number) => Math.floor(from + ((to - from) * percent) / 100);
        report("copying", durationSeconds ? 0 : undefined);
        await runFfmpeg(["-i", source, "-map", "0:v:0", "-map", `0:a:${track}`, "-map_chapters", "-1", ...audio, "-movflags", fragments, partial], signal, (percent) => report("copying", share(0, copyEnd, percent)), durationSeconds);
        // A browser seeks in a fragmented file only with an index (sidx) at the start; without it Chrome loops on small range requests.
        // The index cannot be written while the file grows, so a quick copy of the finished file adds it. The growing file stays for the streams reading it.
        report("indexing", durationSeconds ? copyEnd : undefined);
        await runFfmpeg(["-i", partial, "-c", "copy", "-movflags", "frag_keyframe+empty_moov+delay_moov+default_base_moof+global_sidx", indexed], signal, (percent) => report("indexing", share(copyEnd, indexEnd, percent)), durationSeconds);
        if (!moves) {
            await rename(indexed, target);
        } else {
            // The move to the copies has no progress of its own: the size written so far against the size of the file is the progress.
            const total = (await stat(indexed)).size;
            const timer = setInterval(() => {
                stat(moving).then(
                    (written) => report("indexing", share(indexEnd, 100, Math.min(100, (written.size / total) * 100))),
                    () => undefined
                );
            }, 1000);
            try {
                await copyFile(indexed, moving);
            } finally {
                clearInterval(timer);
            }
            await rename(moving, target);
            await rm(indexed, { force: true });
        }
        await rm(partial, { force: true });
        return target;
    } catch (error) {
        await rm(partial, { force: true });
        await rm(indexed, { force: true });
        await rm(moving, { force: true });
        if (signal.aborted) {
            AppLogger.info(undefined, { message: `[Audio] Cancelled the ${stereo ? "stereo " : ""}file with audio track ${track} of ${source}` });
        } else {
            AppLogger.error(undefined, { message: `[Audio] Could not make the ${stereo ? "stereo " : ""}file with audio track ${track} of ${source}`, error });
        }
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
        // Somebody waits for a copy that was made ahead and is still in the queue: it starts now.
        if (!queue && pending.state.status === "queued") {
            pending.promote();
        }
        return { target, job: pending };
    }
    const partial = partialPath(target);
    const state: MovieCopyState = { id, audio: track, stereo, status: queue ? "queued" : "copying" };
    const update = (status: MovieCopyState["status"], percent?: number) => {
        // Only a change that shows is sent: a new status, or a new whole percent.
        if (state.status !== status || state.percent !== percent) {
            Object.assign(state, { status, percent });
            publish({ ...state });
        }
    };
    failed.delete(name);
    const abort = new AbortController();
    let started: Promise<string> | undefined;
    const run = () =>
        (started ??= abort.signal.aborted
            ? Promise.reject(new Error("The copy was cancelled"))
            : exists(target).then((cached) => (cached ? markPlayed(target).then(() => target) : remux(source, track, stereo, target, abort.signal, update, durationSeconds))));
    // A copy made ahead waits for the one before it, unless it is promoted; one that somebody waits for starts at once.
    let promote = () => undefined as void;
    const before = queueEnd;
    const turn = queue ? Promise.race([before, new Promise<void>((resolve) => (promote = () => resolve()))]) : Promise.resolve();
    const done = turn
        .then(run, run)
        .then(
            (file) => {
                update("done", undefined);
                return file;
            },
            (error) => {
                if (abort.signal.aborted) {
                    publish({ ...state, status: "idle", percent: undefined });
                } else {
                    failed.set(name, { ...state, status: "failed", percent: undefined });
                    publish({ ...state, status: "failed", percent: undefined });
                }
                throw error;
            }
        )
        .finally(() => running.delete(name));
    if (queue) {
        // A copy dropped from the line ends at once, so the next one still waits for the one before it as well.
        queueEnd = Promise.all([before, done.catch(() => undefined)]);
    }
    publish({ ...state });
    const job: Job = {
        done,
        partial,
        state,
        promote: () => promote(),
        cancel: () => {
            abort.abort();
            promote();
        },
        users: 0,
    };
    running.set(name, job);
    return { target, job };
};

/**
 * Starts making the copy of an audio track ahead, after the ones asked for before it, and returns at once. The same copy asked for twice is
 * one job. `update` messages follow on every connection as `movie_copy_state`.
 */
export const prepareAudioCopy = (source: string, id: string, track: number, sourceSize: number, stereo: boolean, durationSeconds?: number): void => {
    start(source, id, track, sourceSize, stereo, { queue: true, durationSeconds }).job.done.catch(() => undefined);
};

/**
 * Stops the copy that is queued or being made, and removes what was written. `in-use` when a stream or a cast waits for or reads it, which
 * is left running; `none` when no copy is being made.
 */
export const cancelAudioCopy = (id: string, track: number, sourceSize: number, stereo: boolean): "cancelled" | "in-use" | "none" => {
    const job = running.get(fileName(id, track, sourceSize, stereo));
    if (!job) {
        return "none";
    }
    if (job.users > 0) {
        return "in-use";
    }
    job.cancel();
    return "cancelled";
};

/** Every copy of every film that is waiting or being made now, in the order they were asked for. */
export const activeAudioCopies = (): MovieCopyState[] => [...running.values()].map((job) => ({ ...job.state }));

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
export const audioTrackFile = (
    source: string,
    id: string,
    track: number,
    sourceSize: number,
    stereo = false,
    durationSeconds?: number
): { done: Promise<string>; release: () => void } => {
    const { job } = start(source, id, track, sourceSize, stereo, { durationSeconds });
    const release = useJob(job);
    // The caller waits for the copy and is a user of it until then, or until it calls `release` because it does not wait any more.
    return { done: job.done.finally(release), release };
};

/** The bytes of the file ffmpeg is writing, from the start, until ffmpeg is done and all of it is read. */
const tail = (partial: string, done: Promise<string>, release: () => void): Readable => {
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
    const stream = Readable.from(read());
    stream.once("close", release);
    return stream;
};

/**
 * Like `audioTrackFile`, but for a copy that is not made yet it gives a stream of the file as it is written, so playback can start at once.
 * The copy is finished even if the stream is dropped. It does not wait for the queue of the copies made ahead: somebody waits for it, and a
 * request that gets no bytes for a minute times out. If the same copy is queued already, the stream waits for it to start.
 */
export const audioTrackFileOrTail = async (
    source: string,
    id: string,
    track: number,
    sourceSize: number,
    stereo = false,
    durationSeconds?: number
): Promise<{ file: string } | { stream: Readable }> => {
    const { target, job } = start(source, id, track, sourceSize, stereo, { durationSeconds });
    const { partial, done, state } = job;
    // The play is a user of the copy until its stream is closed, so the copy is not cancelled under it.
    const release = useJob(job);
    if (await exists(target)) {
        release();
        return { file: target };
    }
    let settled = false;
    done.then(
        () => (settled = true),
        () => (settled = true)
    );
    // Wait while the copy is queued (a copy made ahead that is played now), then give ffmpeg a moment to write the header; a failure at once (bad track) is then a normal error.
    for (let waited = 0; !settled && waited < 50 && !(await exists(partial)); ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (state.status !== "queued") {
            waited++;
        }
    }
    if (await exists(target)) {
        release();
        return { file: target };
    }
    return { stream: tail(partial, done, release) };
};

/**
 * Removes what the cache does not need: leftovers of a failed copy, copies not played for `REMUX_IDLE_MS`, and then the least recently
 * played copies while the rest is over `REMUX_MAX_BYTES`. A copy of a film that is gone or re-converted is never played, so it goes with the idle ones.
 */
const sweep = async (): Promise<void> => {
    try {
        const now = Date.now();
        const files: { file: string; size: number; playedAt: number }[] = [];
        const folders = SCRATCH_DIR === REMUX_DIR ? [REMUX_DIR] : [REMUX_DIR, SCRATCH_DIR];
        for (const { folder, name } of (await Promise.all(folders.map(async (dir) => (await readdir(dir).catch(() => [])).map((name) => ({ folder: dir, name }))))).flat()) {
            const file = path.join(folder, name);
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

/** What the copies take now, for the System page. Unfinished files count too, as they take the disk. */
export const audioCacheUsage = async (): Promise<{ usedBytes: number; limitBytes: number }> => {
    const folders = SCRATCH_DIR === REMUX_DIR ? [REMUX_DIR] : [REMUX_DIR, SCRATCH_DIR];
    let usedBytes = 0;
    for (const dir of folders) {
        for (const name of await readdir(dir).catch(() => [])) {
            usedBytes += (await stat(path.join(dir, name)).catch(() => undefined))?.size ?? 0;
        }
    }
    return { usedBytes, limitBytes: REMUX_MAX_BYTES };
};

/** Removes every copy that is not made or played now (played in the last `REMUX_IN_USE_MS`), to free the disk. A copy that is wanted again is made again. */
export const clearAudioCache = async (): Promise<void> => {
    const now = Date.now();
    const folders = SCRATCH_DIR === REMUX_DIR ? [REMUX_DIR] : [REMUX_DIR, SCRATCH_DIR];
    for (const dir of folders) {
        for (const name of await readdir(dir).catch(() => [])) {
            const file = path.join(dir, name);
            const info = await stat(file).catch(() => undefined);
            if (!info || now - info.mtimeMs < REMUX_IN_USE_MS || [...running.values()].some((job) => job.partial === file)) {
                continue;
            }
            await rm(file, { force: true });
        }
    }
    AppLogger.info(undefined, { message: "[Audio] The audio copies were cleared" });
};

/** Cleans the cache now and then every `REMUX_SWEEP_INTERVAL_MS`. */
export const startAudioCacheCleanup = (): void => {
    void sweep();
    setInterval(() => void sweep(), REMUX_SWEEP_INTERVAL_MS).unref();
};
