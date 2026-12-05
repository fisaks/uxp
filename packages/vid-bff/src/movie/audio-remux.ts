import { AppLogger } from "@uxp/bff-common";
import { spawn } from "child_process";
import { mkdir, open, rename, rm, stat } from "fs/promises";
import path from "path";
import { Readable } from "stream";
import { homeVideoConfig } from "../home-video/home-video.config";

const REMUX_DIR = path.join(homeVideoConfig.cacheDir, "audio-remux");

/** The remuxes being made, by file name, so two requests for the same one wait for one ffmpeg. */
const running = new Map<string, { done: Promise<string>; partial: string }>();

const exists = (file: string) =>
    stat(file).then(
        () => true,
        () => false
    );

const runFfmpeg = (args: string[]) =>
    new Promise<void>((resolve, reject) => {
        const child = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"] });
        let stderr = "";
        child.stderr.on("data", (chunk) => (stderr += chunk));
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-2000)}`))));
    });

const remux = async (source: string, track: number, stereo: boolean, target: string): Promise<string> => {
    await mkdir(REMUX_DIR, { recursive: true });
    const partial = `${target}.partial.mp4`;
    const indexed = `${target}.indexed.mp4`;
    try {
        // Only the first video and the one audio track. A browser plays the first audio track of a file and cannot switch.
        // The track is copied as it is, or for a device that cannot play surround sound encoded again as stereo.
        const audio = stereo ? ["-c:v", "copy", "-c:a", "aac", "-ac", "2", "-b:a", "160k"] : ["-c", "copy"];
        // Fragmented, so the start of the file can be played while ffmpeg is still writing the rest.
        const fragments = "frag_keyframe+empty_moov+delay_moov+default_base_moof";
        await runFfmpeg(["-i", source, "-map", "0:v:0", "-map", `0:a:${track}`, ...audio, "-movflags", fragments, partial]);
        // A browser seeks in a fragmented file only with an index (sidx) at the start; without it Chrome loops on small range requests.
        // The index cannot be written while the file grows, so a quick copy of the finished file adds it. The growing file stays for the streams reading it.
        await runFfmpeg(["-i", partial, "-c", "copy", "-movflags", "frag_keyframe+empty_moov+default_base_moof+global_sidx", indexed]);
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

const fileName = (id: string, track: number, sourceSize: number, stereo: boolean) => `${id}.${track}.${sourceSize}${stereo ? ".st" : ""}.mp4`;

/** True when the copy of an audio track is made, so it is streamed as a file that can be seeked. */
export const audioTrackReady = (id: string, track: number, sourceSize: number, stereo = false): Promise<boolean> =>
    exists(path.join(REMUX_DIR, fileName(id, track, sourceSize, stereo)));

const start = (source: string, id: string, track: number, sourceSize: number, stereo: boolean) => {
    const name = fileName(id, track, sourceSize, stereo);
    const target = path.join(REMUX_DIR, name);
    const pending = running.get(name);
    if (pending) {
        return { target, cached: false, ...pending };
    }
    const partial = `${target}.partial.mp4`;
    const done = exists(target)
        .then((cached) => (cached ? target : remux(source, track, stereo, target)))
        .finally(() => running.delete(name));
    running.set(name, { done, partial });
    return { target, cached: false, done, partial };
};

/**
 * The file to stream for an audio track of a video: a copy of the video with only that track, made the first time and then kept.
 * With `stereo` the track is made stereo, for a device that cannot play surround sound; only ask for it for a track with more than two channels.
 * The size of the source is in the name, so a changed file makes a new copy. The old ones stay until the cache folder is emptied.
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
