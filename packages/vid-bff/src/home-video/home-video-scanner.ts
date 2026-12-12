import { execFile } from "child_process";
import { createHash } from "crypto";
import { readdir, stat } from "fs/promises";
import path from "path";
import { promisify } from "util";
import { HIDDEN_FOLDER_PREFIX, VIDEO_EXTENSIONS } from "./home-video.config";

const execFileAsync = promisify(execFile);

export type ScannedClip = {
    id: string;
    /** The path relative to the home video folder, with `/` as separator. */
    file: string;
    durationSeconds: number;
    width: number;
    height: number;
    sizeBytes: number;
    mtimeMs: number;
    /** The date in the name of the folder or the file, if there is one. */
    parsedDate: string | null;
    /**
     * The start of each chapter in the file, in whole seconds, without the chapters that are shorter than `MIN_CHAPTER_SECONDS`. `[]` when
     * the file has none. Undefined when the file has not been probed for chapters yet, which is what makes the scan probe it.
     */
    chapters?: number[];
};

/** A chapter shorter than this is a transition, not a place worth showing. */
const MIN_CHAPTER_SECONDS = 2;

/** The part of the JSON that `ffprobe -print_format json -show_chapters` prints. */
type FfprobeChapters = { chapters?: Array<{ start_time?: string; end_time?: string }> };

/** The start of each chapter of the file in whole seconds (rounded up, so the frame is inside the chapter), the short ones left out. */
export const probeChapters = async (file: string): Promise<number[]> => {
    const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-print_format", "json", "-show_chapters", file], { maxBuffer: 10 * 1024 * 1024 });
    const { chapters = [] } = JSON.parse(stdout) as FfprobeChapters;
    const starts = chapters
        .map(({ start_time, end_time }) => ({ start: Number(start_time), end: Number(end_time) }))
        .filter(({ start, end }) => Number.isFinite(start) && Number.isFinite(end) && end - start >= MIN_CHAPTER_SECONDS)
        .map(({ start }) => Math.ceil(start));
    return [...new Set(starts)];
};

export const clipId = (file: string) => createHash("sha1").update(file).digest("hex").slice(0, 16);

const DATE_PATTERN = /(?<![0-9])(\d{4})[_-](\d{2})[_-](\d{2})(?![0-9])/;

/** A date like `2009_03_26` or `2009-03-26` in the name of the folder, or else of the file. Only a date that exists counts. */
export const parseDate = (file: string): string | null => {
    const parts = file.split("/");
    for (const name of [parts.length > 1 ? parts[0] : "", parts[parts.length - 1]]) {
        const match = DATE_PATTERN.exec(name);
        if (!match) {
            continue;
        }
        const [, year, month, day] = match;
        const date = new Date(Date.UTC(+year, +month - 1, +day));
        if (date.getUTCFullYear() === +year && date.getUTCMonth() === +month - 1 && date.getUTCDate() === +day) {
            return `${year}-${month}-${day}`;
        }
    }
    return null;
};

/** The part of the JSON that `ffprobe -print_format json -show_format -show_streams` prints that the scanner reads. */
type FfprobeOutput = {
    format?: { duration?: string };
    streams?: Array<{
        codec_type?: string;
        width?: number;
        height?: number;
        channels?: number;
        codec_name?: string;
        tags?: { language?: string; title?: string };
    }>;
};

/** An audio track as the probe finds it. The language is the code in the file, null when it has none or says `und`. The title is the one the file gives the track, such as "Commentary", null when it has none. */
export type ProbedAudioTrack = { language: string | null; channels: number; title: string | null; codec: string };

type Probe = { durationSeconds: number; width: number; height: number; audioTracks: ProbedAudioTrack[] };

export const probe = async (file: string): Promise<Probe> => {
    const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], {
        maxBuffer: 10 * 1024 * 1024,
    });
    const info = JSON.parse(stdout) as FfprobeOutput;
    const video = info.streams?.find((stream) => stream.codec_type === "video");
    const audioTracks = (info.streams ?? [])
        .filter((stream) => stream.codec_type === "audio")
        .map(({ channels, codec_name, tags }) => ({
            language: tags?.language && tags.language !== "und" ? tags.language : null,
            channels: channels ?? 2,
            title: tags?.title?.trim() || null,
            codec: codec_name ?? "",
        }));
    return { durationSeconds: Number(info.format?.duration) || 0, width: video?.width ?? 0, height: video?.height ?? 0, audioTracks };
};

const listVideoFiles = async (folder: string, relative = ""): Promise<string[]> => {
    const files: string[] = [];
    for (const entry of await readdir(path.join(folder, relative), { withFileTypes: true })) {
        const child = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            // A folder that starts with `_` is not library: unfinished uploads and the trash.
            if (entry.name.startsWith(HIDDEN_FOLDER_PREFIX)) {
                continue;
            }
            files.push(...(await listVideoFiles(folder, child)));
        } else if (entry.isFile() && VIDEO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
            files.push(child);
        }
    }
    return files;
};

/** The chapters, or `[]` when the file cannot be probed for them: the clip is still a clip, and it is not probed again until it changes. */
export const probeChaptersOrNone = (file: string): Promise<number[]> => probeChapters(file).catch(() => []);

/** The clips in the folder. A clip that is unchanged since `previous` (same size and time) is not probed again. */
export const scanFolder = async (folder: string, previous: Map<string, ScannedClip>): Promise<ScannedClip[]> => {
    const clips: ScannedClip[] = [];
    for (const file of (await listVideoFiles(folder)).sort()) {
        const { size, mtimeMs } = await stat(path.join(folder, file));
        const known = previous.get(file);
        if (known && known.sizeBytes === size && known.mtimeMs === mtimeMs) {
            // A clip from before chapters were read is probed once for them.
            clips.push(known.chapters ? known : { ...known, chapters: await probeChaptersOrNone(path.join(folder, file)) });
            continue;
        }
        const { durationSeconds, width, height } = await probe(path.join(folder, file));
        const chapters = await probeChaptersOrNone(path.join(folder, file));
        clips.push({ id: clipId(file), file, durationSeconds, width, height, sizeBytes: size, mtimeMs, parsedDate: parseDate(file), chapters });
    }
    return clips;
};
