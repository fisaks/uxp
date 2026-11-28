import { ProbeResult, ProbeStream } from "./ffmpeg";

const BROWSER_VIDEO_CODEC = "h264";
const BROWSER_AUDIO_CODEC = "aac";
/** Subtitle tracks inside a file that are text and can become WebVTT. Bitmap tracks (dvd_subtitle) cannot be shown by a browser or a Chromecast. */
export const TEXT_SUBTITLE_CODECS = new Set(["subrip", "srt", "ass", "ssa", "mov_text", "webvtt", "text"]);
/** A TV or a Chromecast shows 60 frames a second at most, so more (phone slow motion is 120 or 240) is only cost. */
const MAX_FPS = 60;
const HDR_TRANSFERS = new Set(["arib-std-b67", "smpte2084"]);
/** HDR (BT.2020, HLG or PQ) to SDR BT.709: without it the picture is grey and flat in a browser. */
const TONE_MAP = "zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv";

/** A file the browser can play as it is: h264 video and aac audio (or no audio). Only the container may need changing. */
export const isBrowserCompatible = (info: ProbeResult): boolean => {
    const video = info.streams.find((stream) => stream.codec_type === "video");
    const audio = info.streams.filter((stream) => stream.codec_type === "audio");
    return video?.codec_name === BROWSER_VIDEO_CODEC && audio.length > 0 && audio.every((stream) => stream.codec_name === BROWSER_AUDIO_CODEC);
};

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

/** The languages whose audio tracks are kept, besides the original language of the film. A track with no language is kept too, as it may be any of them. */
const KEPT_AUDIO_LANGUAGES = new Set(["eng", "swe", "fin"]);

/** Languages that have two three-letter codes (the bibliographic one is common in files), so `fre` and `fra` are the same language. */
const LANGUAGE_ALIASES: Record<string, string> = {
    fre: "fra", ger: "deu", chi: "zho", dut: "nld", cze: "ces", gre: "ell", per: "fas", rum: "ron", slo: "slk", ice: "isl",
    wel: "cym", baq: "eus", arm: "hye", geo: "kat", mac: "mkd", may: "msa", mao: "mri", bur: "mya", tib: "bod", alb: "sqi",
};
const canonicalLanguage = (code: string) => LANGUAGE_ALIASES[code] ?? code;

/** The track in the original language, else the first track. */
const originalTrack = (audio: ProbeStream[], originalLanguage?: string): ProbeStream | undefined => {
    const wanted = originalLanguage ? canonicalLanguage(originalLanguage) : undefined;
    return (wanted && audio.find((stream) => stream.tags?.language && canonicalLanguage(stream.tags.language) === wanted)) || audio[0];
};

/**
 * The audio tracks to keep, the original language first, which makes it the default: a Korean film is heard in Korean, and only the
 * subtitles change. `originalLanguage` is the three-letter code of the film's language when it is known; without it the first track of the
 * source is taken for the original, as discs list the original first. Then come the tracks in a kept language or with no language, in
 * their order. Commentary and extra mixes in other languages are dropped.
 */
const keptAudio = (info: ProbeResult, originalLanguage?: string): ProbeStream[] => {
    const audio = info.streams.filter((stream) => stream.codec_type === "audio");
    const original = originalTrack(audio, originalLanguage);
    const others = audio.filter((stream) => {
        const language = stream.tags?.language;
        return stream !== original && (!language || language === "und" || KEPT_AUDIO_LANGUAGES.has(canonicalLanguage(language)));
    });
    return original ? [original, ...others] : [];
};

/** The most channels a track keeps (7.1). More is downmixed to this. */
const MAX_AUDIO_CHANNELS = 8;

/** The `-map` and codec arguments that make audio track `index` of the source output track `out`. Stereo stays stereo at 160k; surround
 * keeps its channels (at most 7.1), 5.1 at 384k and 7.1 at 512k, so it is not downmixed. */
export const aacTrackArgs = (stream: ProbeStream, index: number, out: number): string[] => {
    const channels = stream.channels ?? 2;
    return [
        "-map", `0:a:${index}`,
        "-c:a:" + out, "aac",
        "-disposition:a:" + out, out === 0 ? "default" : "0",
        "-b:a:" + out, channels > 6 ? "512k" : channels > 2 ? "384k" : "160k",
        ...(channels > 2 ? ["-ac:" + out, String(Math.min(channels, MAX_AUDIO_CHANNELS))] : []),
    ];
};

/** The audio arguments of the kept tracks. */
const audioArgs = (info: ProbeResult, originalLanguage?: string): string[] => {
    const audio = info.streams.filter((stream) => stream.codec_type === "audio");
    return keptAudio(info, originalLanguage).flatMap((stream, out) => aacTrackArgs(stream, audio.indexOf(stream), out));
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

/** Everything that is decided about a conversion, as data: a runner needs no knowledge of the rules, only ffmpeg. */
export type ConvertPlan = {
    mode: ConvertMode;
    /** More than one part: `{input}` is an ffmpeg concat list file of the parts, not a video. */
    concat: boolean;
    /** Makes the film from `{input}` into `{output}` (a `.mp4`). */
    ffmpegArgs: string[];
    /** Only for a single part, merged parts carry no subtitles. */
    subtitleTracks: SubtitleTrackJob[];
    /** Subtitle tracks that were left out, with the reason. */
    skippedSubtitles: string[];
    /** What the output must have, for the caller to check it. */
    expected: { durationSeconds: number; audioTracks: number };
};

/** Decides how to make one film (one or several parts) a browser-playable mp4 with faststart, and which subtitle tracks become WebVTT. */
export const planConversion = (probes: ProbeResult[], originalLanguage?: string): ConvertPlan => {
    const first = probes[0];
    const concat = probes.length > 1;
    const mode: ConvertMode = !concat && isBrowserCompatible(first) ? "copy" : "transcode";
    const audio = first.streams.filter((stream) => stream.codec_type === "audio");

    let ffmpegArgs: string[];
    let audioTracks: number;
    if (mode === "copy") {
        // Every track is copied, the original language first so that it is the default.
        const original = originalTrack(audio, originalLanguage);
        const order = original ? [original, ...audio.filter((stream) => stream !== original)] : [];
        const maps = order.flatMap((stream, out) => ["-map", `0:a:${audio.indexOf(stream)}`, `-disposition:a:${out}`, out === 0 ? "default" : "0"]);
        ffmpegArgs = ["-i", INPUT_PLACEHOLDER, "-map", "0:v:0", ...maps, "-c", "copy", "-movflags", "+faststart", OUTPUT_PLACEHOLDER];
        audioTracks = order.length;
    } else {
        ffmpegArgs = [
            ...(concat ? ["-f", "concat", "-safe", "0"] : []),
            "-i", INPUT_PLACEHOLDER,
            "-map", "0:v:0",
            "-vf", videoFilter(first),
            "-c:v", "libx264", "-preset", "medium", "-crf", "20",
            ...audioArgs(first, originalLanguage),
            "-movflags", "+faststart", OUTPUT_PLACEHOLDER,
        ];
        audioTracks = keptAudio(first, originalLanguage).length;
    }

    const subtitleTracks: SubtitleTrackJob[] = [];
    const skippedSubtitles: string[] = [];
    if (!concat) {
        for (const stream of first.streams.filter((s) => s.codec_type === "subtitle")) {
            if (!TEXT_SUBTITLE_CODECS.has(stream.codec_name ?? "")) {
                skippedSubtitles.push(`track ${stream.index} is ${stream.codec_name} (pictures)`);
                continue;
            }
            const language = stream.tags?.language ?? null;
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
        skippedSubtitles,
        expected: { durationSeconds: probes.reduce((sum, info) => sum + (Number(info.format.duration) || 0), 0), audioTracks },
    };
};
