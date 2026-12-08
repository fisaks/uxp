import { canonicalLanguage, selectAudio } from "@vid/common";
import { ProbeResult, ProbeStream } from "./ffmpeg";

const BROWSER_VIDEO_CODEC = "h264";
/** Subtitle tracks inside a file that are text and can become WebVTT. Bitmap tracks cannot be shown by a browser or a Chromecast. */
/** Picture tracks the agent can read with OCR: DVD (VobSub) and Blu-ray (PGS). */
export const PICTURE_SUBTITLE_CODECS = new Set(["dvd_subtitle", "hdmv_pgs_subtitle"]);
export const TEXT_SUBTITLE_CODECS = new Set(["subrip", "srt", "ass", "ssa", "mov_text", "webvtt", "text"]);
/** A TV or a Chromecast shows 60 frames a second at most, so more (phone slow motion is 120 or 240) is only cost. */
const MAX_FPS = 60;
const HDR_TRANSFERS = new Set(["arib-std-b67", "smpte2084"]);
/** HDR (BT.2020, HLG or PQ) to SDR BT.709: without it the picture is grey and flat in a browser. */
const TONE_MAP = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv";

/** The chapters of a disc title become a text track in the mp4, which nothing here shows or plays. */
const NO_CHAPTERS = ["-map_chapters", "-1"];

/** A file whose video the browser can play as it is: h264. Only the container and the audio may need changing. */
export const isVideoCopyable = (info: ProbeResult): boolean =>
    info.streams.find((stream) => stream.codec_type === "video")?.codec_name === BROWSER_VIDEO_CODEC;

/** The video filters of a converted video: frame rate cap first (fewer frames to tone map), then HDR to SDR, then even size and 8 bit. */
export const videoFilter = (info: ProbeResult): string => {
    const video = info.streams.find((stream) => stream.codec_type === "video");
    const [num, den] = (video?.r_frame_rate ?? "").split("/").map(Number);
    const fps = den > 0 ? num / den : 0;
    return [
        ...(fps > MAX_FPS ? [`fps=${MAX_FPS}`] : []),
        ...(HDR_TRANSFERS.has(video?.color_transfer ?? "") ? [TONE_MAP] : []),
        "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "format=yuv420p",
    ].join(",");
};

/** What a conversion keeps of the source: the audio and subtitle languages (ISO 639-2), and the language of the film. */
export type KeepOptions = {
    /** The language whose track goes first (the default): the film's own language, or the one the user chose instead. Without it the first audio track is taken. */
    originalLanguage?: string | null;
    audioLanguages: string[];
    subtitleLanguages: string[];
};

/** The audio tracks of the source to keep, the original language first. */
const keptAudio = (info: ProbeResult, options: KeepOptions): ProbeStream[] =>
    selectAudio(
        info.streams.filter((stream) => stream.codec_type === "audio").map((stream) => ({ stream, language: stream.tags?.language, channels: stream.channels })),
        { originalLanguage: options.originalLanguage, wanted: options.audioLanguages }
    ).map((track) => track.stream);

/** The most channels a track keeps (7.1). More is downmixed to this. */
/** Dolby tracks go to the amplifier as they are: a Chromecast decodes AAC itself and plays it as stereo, but passes AC-3 and E-AC-3 on. */
const DOLBY_CODECS = new Set(["ac3", "eac3"]);
const MAX_DOLBY_CHANNELS = 6;

/** The layout AC-3 gets for a channel count. A count alone (`-ac`) leaves the layout unknown, and some Windows players then play no sound. */
const DOLBY_LAYOUTS: Record<number, string> = { 3: "3.0", 4: "4.0", 5: "5.0", 6: "5.1" };

/** The `-map` and codec arguments that make audio track `index` of the source output track `out`. Dolby (AC-3, E-AC-3) and stereo AAC are
 * copied. Other surround (DTS, TrueHD, PCM, FLAC, AAC) becomes AC-3 at 640k, 5.1 at most (7.1 is mixed down), and other stereo AAC at 160k. */
export const audioTrackArgs = (stream: ProbeStream, index: number, out: number): string[] => {
    const channels = stream.channels ?? 2;
    const codec = stream.codec_name ?? "";
    const common = ["-map", `0:a:${index}`, "-disposition:a:" + out, out === 0 ? "default" : "0"];
    if (DOLBY_CODECS.has(codec) || (channels <= 2 && codec === "aac")) {
        return [...common, "-c:a:" + out, "copy"];
    }
    if (channels <= 2) {
        return [...common, "-c:a:" + out, "aac", "-b:a:" + out, "160k"];
    }
    return [
        ...common,
        "-c:a:" + out, "ac3",
        "-b:a:" + out, "640k",
        "-filter:a:" + out, `aformat=channel_layouts=${DOLBY_LAYOUTS[Math.min(channels, MAX_DOLBY_CHANNELS)]}`,
    ];
};

/** The audio arguments of the kept tracks. */
const audioArgs = (info: ProbeResult, options: KeepOptions): string[] => {
    const audio = info.streams.filter((stream) => stream.codec_type === "audio");
    return keptAudio(info, options).flatMap((stream, out) => audioTrackArgs(stream, audio.indexOf(stream), out));
};

/** In the arguments of a plan, replaced by the input file (for several parts: the concat list file) and the output file. */
export const INPUT_PLACEHOLDER = "{input}";
export const OUTPUT_PLACEHOLDER = "{output}";

export const fillPlaceholders = (args: string[], input: string, output: string): string[] =>
    args.map((arg) => (arg === INPUT_PLACEHOLDER ? input : arg === OUTPUT_PLACEHOLDER ? output : arg));

export type ConvertMode = "copy" | "transcode";

/** A text subtitle track of the source that becomes a WebVTT file. */
export type SubtitleTrackJob = {
    /** The end of the file name, after the base name of the output: `.eng.vtt`. */
    suffix: string;
    language: string | null;
    /** For `{input}` and `{output}`, the same as the film. */
    ffmpegArgs: string[];
};

/** A picture (DVD or Blu-ray) subtitle track of the source that the agent reads into a WebVTT file with OCR. */
export type PictureSubtitleJob = {
    /** The end of the file name, after the base name of the output: `.eng.vtt`. */
    suffix: string;
    /** ISO 639-2, the language OCR reads it in. */
    language: string;
    /** The place among the subtitle streams of the source (0 is the first), not the stream index of the file. */
    stream: number;
    /** The ffmpeg codec name of the track, which tells the agent how to decode it. */
    codec: string;
};

/** Everything that is decided about a conversion, as data: a runner needs no knowledge of the rules, only ffmpeg. */
export type ConvertPlan = {
    mode: ConvertMode;
    /** More than one part: `{input}` is an ffmpeg concat list file of the parts, not a video. */
    concat: boolean;
    /** Makes the film from `{input}` into `{output}` (a `.mp4`). */
    ffmpegArgs: string[];
    /** Only for a single part, merged parts carry no subtitles. */
    subtitleTracks: SubtitleTrackJob[];
    /** Only for a single part. One track per wanted language, the first of it. */
    pictureSubtitles: PictureSubtitleJob[];
    /** Subtitle tracks that were left out, with the reason. */
    skippedSubtitles: string[];
    /** What the output must have, for the caller to check it. */
    expected: { durationSeconds: number; audioTracks: number };
};

/** Decides how to make one film (one or several parts) a Chromecast-playable mp4 with faststart, and which subtitle tracks become WebVTT. */
export const planConversion = (probes: ProbeResult[], options: KeepOptions): ConvertPlan => {
    const first = probes[0];
    const concat = probes.length > 1;
    const mode: ConvertMode = !concat && isVideoCopyable(first) ? "copy" : "transcode";
    const kept = keptAudio(first, options);

    let ffmpegArgs: string[];
    if (mode === "copy") {
        // The video is copied; the kept tracks come with the original language first so that it is the default.
        ffmpegArgs = ["-i", INPUT_PLACEHOLDER, "-map", "0:v:0", "-c:v", "copy", ...audioArgs(first, options), "-movflags", "+faststart", ...NO_CHAPTERS, OUTPUT_PLACEHOLDER];
    } else {
        ffmpegArgs = [
            ...(concat ? ["-f", "concat", "-safe", "0"] : []),
            "-i", INPUT_PLACEHOLDER,
            "-map", "0:v:0",
            "-vf", videoFilter(first),
            "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            ...audioArgs(first, options),
            "-movflags", "+faststart", ...NO_CHAPTERS, OUTPUT_PLACEHOLDER,
        ];
    }

    const wantedSubtitles = new Set(options.subtitleLanguages.map(canonicalLanguage));
    const subtitleTracks: SubtitleTrackJob[] = [];
    const pictureSubtitles: PictureSubtitleJob[] = [];
    const skippedSubtitles: string[] = [];
    if (!concat) {
        const subtitleStreams = first.streams.filter((s) => s.codec_type === "subtitle");
        for (const [ordinal, stream] of subtitleStreams.entries()) {
            const language = stream.tags?.language ?? null;
            if (PICTURE_SUBTITLE_CODECS.has(stream.codec_name ?? "")) {
                const canonical = language && language !== "und" ? canonicalLanguage(language) : null;
                if (!canonical) {
                    skippedSubtitles.push(`track ${stream.index} is pictures with no language`);
                } else if (!wantedSubtitles.has(canonical)) {
                    skippedSubtitles.push(`track ${stream.index} is ${language}, not wanted`);
                } else if (pictureSubtitles.some((job) => job.language === canonical)) {
                    skippedSubtitles.push(`track ${stream.index} is a second ${language} track`);
                } else {
                    pictureSubtitles.push({ suffix: `.${language}.vtt`, language: canonical, stream: ordinal, codec: stream.codec_name ?? "" });
                }
                continue;
            }
            if (!TEXT_SUBTITLE_CODECS.has(stream.codec_name ?? "")) {
                skippedSubtitles.push(`track ${stream.index} is ${stream.codec_name} (pictures, cannot be read)`);
                continue;
            }
            // A track with no language may be any of them, so it stays.
            if (language && language !== "und" && !wantedSubtitles.has(canonicalLanguage(language))) {
                skippedSubtitles.push(`track ${stream.index} is ${language}, not wanted`);
                continue;
            }
            subtitleTracks.push({
                suffix: `.${language ?? stream.index}.vtt`,
                language,
                ffmpegArgs: ["-i", INPUT_PLACEHOLDER, "-map", `0:${stream.index}`, "-f", "webvtt", OUTPUT_PLACEHOLDER],
            });
        }
    }

    return {
        mode,
        concat,
        ffmpegArgs,
        subtitleTracks,
        pictureSubtitles,
        skippedSubtitles,
        expected: { durationSeconds: probes.reduce((sum, info) => sum + (Number(info.format.duration) || 0), 0), audioTracks: kept.length },
    };
};
