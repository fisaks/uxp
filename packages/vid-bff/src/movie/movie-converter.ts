import fs from "fs";
import path from "path";
import { ConvertMode, fillPlaceholders, KeepOptions, planConversion } from "./convert-plan";
import { probe, runFfmpeg } from "./ffmpeg";

export type SubtitleOutput = {
    /** Path of the WebVTT file written. */
    file: string;
    language: string | null;
};

export type ConvertOptions = KeepOptions & {
    /** Video files in play order. More than one is merged into one output. */
    inputs: string[];
    /** The output `.mp4`. The subtitle files are written next to it with the same base name. */
    output: string;
    /** External text subtitle files that belong to the film. */
    subtitleFiles: string[];
    dryRun: boolean;
    log: (message: string) => void;
    /** Gets 0 to 100 while the film is made, when the length of the source is known. */
    onProgress?: (percent: number) => void;
};

export type ConvertResult = {
    status: "converted" | "exists" | "dry-run";
    mode: ConvertMode;
    subtitles: SubtitleOutput[];
    /** Subtitle files or tracks that were left out, with the reason. */
    skippedSubtitles: string[];
};

const run = async (args: string[], log: (message: string) => void, onSeconds?: (seconds: number) => void) => {
    log(`ffmpeg ${args.join(" ")}`);
    await runFfmpeg(args, onSeconds);
};

/** Writes through a `.partial` file so a stopped run never leaves a broken file that a later run takes for finished. */
const writeAtomically = async (output: string, make: (partial: string) => Promise<void>) => {
    const partial = `${output}.partial.${path.extname(output).slice(1)}`;
    fs.rmSync(partial, { force: true });
    await make(partial);
    fs.renameSync(partial, output);
};

const isUtf8 = (file: string) => {
    try {
        new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(file));
        return true;
    } catch {
        return false;
    }
};

/** A `.sub` is either MicroDVD text or VobSub (an MPEG program stream with pictures, which needs its `.idx` and cannot be shown). */
const subtitleFormat = (file: string): "srt" | "microdvd" | null => {
    const extension = path.extname(file).toLowerCase();
    if (extension === ".srt") {
        return "srt";
    }
    if (extension === ".sub") {
        const head = fs.readFileSync(file).subarray(0, 64).toString("latin1");
        return /^\s*\{\d+\}\{\d+\}/.test(head) ? "microdvd" : null;
    }
    return null;
};

/**
 * Writes a subtitle file as WebVTT. The frames of a MicroDVD file count at the frame rate of the video, which the header of the file
 * (`{1}{1}23.976`) often gets wrong: this file's header said 23.976 for a 25 fps rip, so every line came 4 % late. The header is left out and
 * the frame rate of the video is used.
 */
const toWebVtt = async (input: string, output: string, format: "srt" | "microdvd", videoFps: string, log: (message: string) => void) => {
    // Old Swedish subtitle files are in Windows-1252, not UTF-8.
    const charset = isUtf8(input) ? [] : ["-sub_charenc", "CP1252"];
    if (format === "microdvd") {
        const withoutHeader = `${output}.nohdr.sub`;
        fs.writeFileSync(withoutHeader, fs.readFileSync(input).toString("latin1").replace(/^\s*\{1\}\{1\}[^\r\n]*\r?\n/, ""), "latin1");
        try {
            await writeAtomically(output, (partial) =>
                run([...charset, "-f", "microdvd", "-subfps", videoFps, "-i", withoutHeader, "-f", "webvtt", partial], log)
            );
        } finally {
            fs.rmSync(withoutHeader, { force: true });
        }
        return;
    }
    await writeAtomically(output, (partial) => run([...charset, "-i", input, "-f", "webvtt", partial], log));
};

/** Converts one film (one or several parts) to a browser-playable mp4 with faststart, and its subtitles to WebVTT. The rules are in the plan. */
export const convertMovie = async (options: ConvertOptions): Promise<ConvertResult> => {
    const { inputs, output, subtitleFiles, dryRun, log, onProgress } = options;
    const probes = await Promise.all(inputs.map(probe));
    const plan = planConversion(probes, options);
    const base = output.slice(0, output.length - path.extname(output).length);
    const skippedSubtitles = plan.skippedSubtitles.map((reason) => `${inputs[0]}: ${reason}`);
    for (const track of plan.pictureSubtitles) {
        skippedSubtitles.push(`${inputs[0]}: ${track.language} pictures are read only by the rip agent`);
    }
    const subtitles: SubtitleOutput[] = [];

    const jobs: Array<{ vtt: string; language: string | null; make: () => Promise<void> }> = [];
    const videoFps = probes[0].streams.find((stream) => stream.codec_type === "video")?.r_frame_rate ?? "25/1";
    for (const file of subtitleFiles) {
        const format = subtitleFormat(file);
        if (!format) {
            skippedSubtitles.push(`${file}: not text (VobSub pictures)`);
            continue;
        }
        const vtt = `${base}${subtitleFiles.length > 1 ? `.${jobs.length + 1}` : ""}.vtt`;
        jobs.push({ vtt, language: null, make: () => toWebVtt(file, vtt, format, videoFps, log) });
    }
    for (const track of plan.subtitleTracks) {
        const vtt = `${base}${track.suffix}`;
        jobs.push({
            vtt,
            language: track.language,
            make: () => writeAtomically(vtt, (partial) => run(fillPlaceholders(track.ffmpegArgs, inputs[0], partial), log)),
        });
    }
    for (const job of jobs) {
        subtitles.push({ file: job.vtt, language: job.language });
    }

    const mode: ConvertMode = plan.mode;
    if (dryRun) {
        return { status: "dry-run", mode, subtitles, skippedSubtitles };
    }
    fs.mkdirSync(path.dirname(output), { recursive: true });

    let status: ConvertResult["status"] = "exists";
    if (!fs.existsSync(output)) {
        status = "converted";
        const { durationSeconds } = plan.expected;
        const onSeconds = durationSeconds > 0 && onProgress ? (seconds: number) => onProgress(Math.min(100, Math.floor((seconds / durationSeconds) * 100))) : undefined;
        await writeAtomically(output, async (partial) => {
            if (!plan.concat) {
                await run(fillPlaceholders(plan.ffmpegArgs, inputs[0], partial), log, onSeconds);
                return;
            }
            const listFile = `${partial}.txt`;
            const quote = (file: string) => `'${path.resolve(file).replace(/'/g, "'\\''")}'`;
            fs.writeFileSync(listFile, inputs.map((file) => `file ${quote(file)}`).join("\n"));
            try {
                await run(fillPlaceholders(plan.ffmpegArgs, listFile, partial), log, onSeconds);
            } finally {
                fs.rmSync(listFile, { force: true });
            }
        });
    }
    for (const job of jobs) {
        if (!fs.existsSync(job.vtt)) {
            await job.make();
        }
    }
    return { status, mode, subtitles, skippedSubtitles };
};
