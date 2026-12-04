import { AppLogger } from "@uxp/bff-common";
import { execFile } from "child_process";
import { mkdir, rename, rm, stat } from "fs/promises";
import path from "path";
import { promisify } from "util";
import { homeVideoConfig } from "../home-video/home-video.config";

const execFileAsync = promisify(execFile);

const REMUX_DIR = path.join(homeVideoConfig.cacheDir, "audio-remux");

/** The remuxes being made, by file name, so two requests for the same one wait for one ffmpeg. */
const running = new Map<string, Promise<string>>();

const exists = (file: string) =>
    stat(file).then(
        () => true,
        () => false
    );

const remux = async (source: string, track: number, stereo: boolean, target: string): Promise<string> => {
    await mkdir(REMUX_DIR, { recursive: true });
    const partial = `${target}.partial.mp4`;
    try {
        // Only the first video and the one audio track. A browser plays the first audio track of a file and cannot switch.
        // The track is copied as it is, or for a device that cannot play surround sound encoded again as stereo.
        const audio = stereo ? ["-c:v", "copy", "-c:a", "aac", "-ac", "2", "-b:a", "160k"] : ["-c", "copy"];
        await execFileAsync(
            "ffmpeg",
            ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", source, "-map", "0:v:0", "-map", `0:a:${track}`, ...audio, "-movflags", "+faststart", partial],
            { maxBuffer: 16 * 1024 * 1024 }
        );
        await rename(partial, target);
        return target;
    } catch (error) {
        await rm(partial, { force: true });
        AppLogger.error(undefined, { message: `[Audio] Could not make the ${stereo ? "stereo " : ""}file with audio track ${track} of ${source}`, error });
        throw error;
    }
};

/**
 * The file to stream for an audio track of a video: a copy of the video with only that track, made the first time and then kept.
 * With `stereo` the track is made stereo, for a device that cannot play surround sound; only ask for it for a track with more than two channels.
 * The size of the source is in the name, so a changed file makes a new copy. The old ones stay until the cache folder is emptied.
 */
export const audioTrackFile = (source: string, id: string, track: number, sourceSize: number, stereo = false): Promise<string> => {
    const name = `${id}.${track}.${sourceSize}${stereo ? ".st" : ""}.mp4`;
    const target = path.join(REMUX_DIR, name);
    const pending = running.get(name);
    if (pending) {
        return pending;
    }
    const made = exists(target)
        .then((done) => (done ? target : remux(source, track, stereo, target)))
        .finally(() => running.delete(name));
    running.set(name, made);
    return made;
};
