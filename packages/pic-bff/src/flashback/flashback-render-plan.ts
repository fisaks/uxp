import { FlashbackCaptionPosition, FlashbackOutputHeight, FlashbackRenderMode, FlashbackTiming } from "@pic/common";
import path from "path";
import { captionOverlayPlace } from "./flashback-text";
import { Screen, pairScreens } from "./flashback-pairs";
import { AUDIO_CROSSFADE_SEC, overlapSec, songLayout } from "./flashback-timing";

/** Pure: turns a project into the ffmpeg runs that render it. Nothing here touches a file or starts a process. */

export const FPS = 30;
/** Photos per ffmpeg run, so that one run stays near 4 GB: a clip costs about 1 GB at 4K (measured: 13 photos = 13 GB) and about a quarter of that at 1080p. The runs are joined without re-encoding. */
export const chunkPhotos = (mode: FlashbackRenderMode, outputHeight: FlashbackOutputHeight): number => (mode === "full" && outputHeight === 2160 ? 3 : 12);
/** A slot shorter than this gets no motion and only the plain fade. */
export const MIN_MOTION_SLOT_SEC = 1.5;
/** The video fades in from black and out to black over this long (less in a very short video). */
const BLACK_FADE_SEC = 1;
/** Longest cross-transition between two photos; a third of the slot when that is shorter. */
const MAX_TRANSITION_SEC = 1;

/** The transitions the user chose from the sample reel (ffmpeg `xfade` names). */
export const TRANSITIONS = [
    "fade", "dissolve", "hblur", "smoothleft", "smoothright", "smoothup", "smoothdown", "circleopen", "circleclose", "radial", "slideleft", "slideright", "zoomin", "wipeleft",
    "wiperight", "circlecrop", "pixelize", "diagtl", "squeezeh", "coverleft", "revealleft", "horzopen", "vertopen", "distance", "fadegrays", "rectcrop", "hlslice", "hlwind",
] as const;

export type Effect = "zoomin" | "zoomout" | "panleft" | "panright" | "pandown" | "panup" | "slowzoom" | "still";

/** How the window moves over the image: zoom z0 to z1 (the window is the image / zoom), and its place from 0 (left/top) to 1 (right/bottom) of the room it has. */
type Motion = { z0: number; z1: number; fx0: number; fx1: number; fy0: number; fy1: number };

const LANDSCAPE_EFFECTS = ["zoomin", "zoomout", "panleft", "panright"] as const;
const PORTRAIT_EFFECTS = ["pandown", "panup"] as const;
/** A portrait photo stands on a blurred copy of itself; the frame is this much smaller than that canvas, which gives the room to pan. */
const PORTRAIT_ZOOM = 1.15;
/** The most a landscape image is made bigger than the frame to have room for the motion. */
export const LANDSCAPE_CANVAS = 1.2;

const MOTIONS: Record<Effect, (portrait: boolean) => Motion> = {
    zoomin: () => ({ z0: 1, z1: 1.12, fx0: 0.5, fx1: 0.5, fy0: 0.5, fy1: 0.5 }),
    zoomout: () => ({ z0: 1.12, z1: 1, fx0: 0.5, fx1: 0.5, fy0: 0.5, fy1: 0.5 }),
    panleft: () => ({ z0: 1.1, z1: 1.1, fx0: 1, fx1: 0, fy0: 0.5, fy1: 0.5 }),
    panright: () => ({ z0: 1.1, z1: 1.1, fx0: 0, fx1: 1, fy0: 0.5, fy1: 0.5 }),
    pandown: () => ({ z0: PORTRAIT_ZOOM, z1: PORTRAIT_ZOOM, fx0: 0.5, fx1: 0.5, fy0: 0, fy1: 1 }),
    panup: () => ({ z0: PORTRAIT_ZOOM, z1: PORTRAIT_ZOOM, fx0: 0.5, fx1: 0.5, fy0: 1, fy1: 0 }),
    slowzoom: () => ({ z0: 1, z1: 1.05, fx0: 0.5, fx1: 0.5, fy0: 0.5, fy1: 0.5 }),
    still: (portrait) => ({ z0: portrait ? PORTRAIT_ZOOM : 1, z1: portrait ? PORTRAIT_ZOOM : 1, fx0: 0.5, fx1: 0.5, fy0: 0.5, fy1: 0.5 }),
};

export type RenderSong = { file: string; durationSec: number; gainDb: number };

export type RenderPlanInput = {
    mode: FlashbackRenderMode;
    outputHeight: FlashbackOutputHeight;
    seed: number;
    /** In video order: photos and cards. A card is a ready 16:9 picture; `zoom` (its background is a photo) lets it move slowly, any other card stands still. */
    items: { portrait: boolean; fit?: boolean; card?: { zoom: boolean }; caption?: { position: FlashbackCaptionPosition } }[];
    /** From computeTiming with the real song lengths. */
    timing: FlashbackTiming;
    /** In list order, `durationSec` the real length; the same lengths the timing was computed with. */
    songs: RenderSong[];
    /** The scratch folder every file of the plan is in. */
    dir: string;
    /** The finished video. */
    outFile: string;
    /** A picture frame laid over the whole video: the photos are made at the size of its window (`window`, in pixels of the video) and the picture `file` goes on top. */
    border?: { window: { x: number; y: number; w: number; h: number; round: boolean }; file: string; /** Two ovals: the windows of the ovals, relative to `window`. Items then come two to a screen. */ panes?: { x: number; y: number; w: number; h: number }[] };
    /** What fills the area outside the frame (only with `border`, whose `file` is then the frame with a see-through outside). */
    backdrop?: RenderBackdrop;
};

/**
 * The files of a backdrop for the render. Every part runs on the video's frame line, so a run that starts later picks it up where the run before left it.
 * `background`: a still picture W x H, or (with `loopSec`) an opaque video that loops. `layers`: pictures W x H that tile, scrolled `v` / `h` of their
 * height / width per frame (the `scroll` filter: v < 0 moves down, h > 0 moves left), far to near; `front` ones go over the frame. `near`: a looping
 * near layer, a premultiplied colour video and its matte, over the frame (`front`) or under the photo. `light`: a looping light video, white in the
 * window, multiplied over everything last (so the frame is lit too).
 */
export type RenderBackdrop = {
    /** W x H grey, white in the window(s): the clips are cut to it, so nothing of them shows outside the window. */
    mask: string;
    background: { file: string; loopSec?: number };
    layers: { file: string; v: number; h: number; front: boolean }[];
    near?: { colour: string; matte: string; loopSec: number; front: boolean };
    light?: { file: string; loopSec: number };
};

/** The picture a photo needs for its clip. Landscape: the photo cut to the frame's shape. Portrait, or `fit`: the photo on a blurred copy of itself. */
export type FrameImage = { index: number; portrait: boolean; fit: boolean; card: boolean; file: string; maxWidth: number; maxHeight: number };

/**
 * The picture of the text over a photo (transparent, cropped to the text; the service draws it). `fade`: the text fades in after the transition into
 * the photo and out before the next one; else it is there for the whole clip and goes with the transitions. Always still, whatever the photo does.
 */
export type CaptionImage = { index: number; file: string; fade: boolean; position: FlashbackCaptionPosition; /** The picture is the size of the clip with the text already in place (a round or oval window). */ placed: boolean };

/** How long a caption takes to fade, and the shortest time it may then stand fully visible (else it stays for the whole clip). */
const CAPTION_FADE_SEC = 0.5;
const CAPTION_MIN_HOLD_SEC = 1;

export type FfmpegRun = {
    args: string[];
    /** Files to write before the run: path and text. */
    files: { path: string; text: string }[];
    /** Frames the run writes (for the progress bar). */
    frames: number;
};

export type RenderPlan = {
    width: number;
    height: number;
    /** The size of the pictures of the clips: the video's, or the window of the border. */
    clipWidth: number;
    clipHeight: number;
    /** The size of one item's picture: the clip's, or one oval's. */
    itemWidth: number;
    itemHeight: number;
    /** What stands on the video at the same time, in order; the slot, the transitions and the clips count these. */
    screens: Screen[];
    totalFrames: number;
    effects: Effect[];
    /** The transition between photo i and i+1 at index i. */
    transitions: string[];
    images: FrameImage[];
    /** The photos that have text over them, by index. */
    captions: CaptionImage[];
    chunks: FfmpegRun[];
    final: FfmpegRun;
};

/** Small seeded generator: the same seed gives the same sequence. */
export const mulberry32 = (seed: number): (() => number) => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

/**
 * Never the same motion twice in a row (stills are all the same and exempt). A card does not draw from the generator and does not count as the
 * previous motion: the photos get the same motions with or without cards between them.
 */
export const pickEffects = (seed: number, items: { portrait: boolean; card?: { zoom: boolean } }[], still: boolean): Effect[] => {
    const rnd = mulberry32(seed);
    const effects: Effect[] = [];
    let previous: Effect | undefined;
    for (const photo of items) {
        if (photo.card) {
            effects.push(!still && photo.card.zoom ? "slowzoom" : "still");
            continue;
        }
        if (still) {
            effects.push("still");
            continue;
        }
        const choices: readonly Effect[] = (photo.portrait ? PORTRAIT_EFFECTS : LANDSCAPE_EFFECTS).filter((e) => e !== previous);
        const effect = choices[Math.floor(rnd() * choices.length)];
        effects.push(effect);
        previous = effect;
    }
    return effects;
};

/** Pure random from the chosen set, so the same one may come twice. A slot too short for a transition gets the plain fade. */
export const pickTransitions = (seed: number, count: number, plainFade: boolean): string[] => {
    const rnd = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    const result: string[] = [];
    for (let i = 0; i < count; i++) result.push(plainFade ? "fade" : TRANSITIONS[Math.floor(rnd() * TRANSITIONS.length)]);
    return result;
};

const num = (x: number): string => String(Math.round(x * 1e6) / 1e6);
const lerp = (a: number, b: number, p: string): string => (a === b ? num(a) : `(${num(a)}+${num(b - a)}*${p})`);

/** The `perspective` filter for one clip. Its corners are floats, so the motion is smooth to a fraction of a pixel. `frames` = the frames the whole clip would have (a tail or a trimmed clip is part of it). */
const motionFilter = (m: Motion, frames: number): string => {
    const p = `(on/${frames})`;
    const zz = lerp(m.z0, m.z1, p);
    const ww = `(W/${zz})`;
    const wh = `(H/${zz})`;
    const x0 = `((W-${ww})*${lerp(m.fx0, m.fx1, p)})`;
    const y0 = `((H-${wh})*${lerp(m.fy0, m.fy1, p)})`;
    return `perspective=x0='${x0}':y0='${y0}':x1='${x0}+${ww}':y1='${y0}':x2='${x0}':y2='${y0}+${wh}':x3='${x0}+${ww}':y3='${y0}+${wh}':interpolation=cubic:sense=source:eval=frame`;
};

const even = (x: number): number => Math.max(2, Math.round(x / 2) * 2);

type Settings = { width: number; height: number; clipWidth: number; clipHeight: number; itemWidth: number; itemHeight: number; preset: string; crf: number; audioBitrate: string };

/** The size of the video: a draft has one size, a full render follows the chosen resolution. */
export const videoSize = (mode: FlashbackRenderMode, outputHeight: FlashbackOutputHeight): { width: number; height: number } =>
    mode === "draft" ? { width: 640, height: 360 } : { width: outputHeight === 2160 ? 3840 : 1920, height: outputHeight === 2160 ? 2160 : 1080 };

const settingsOf = (input: RenderPlanInput): Settings => {
    const s = { ...videoSize(input.mode, input.outputHeight), ...(input.mode === "draft" ? { preset: "ultrafast", crf: 28, audioBitrate: "96k" } : { preset: "veryfast", crf: 20, audioBitrate: "192k" }) };
    const clipWidth = input.border?.window.w ?? s.width;
    const clipHeight = input.border?.window.h ?? s.height;
    const pane = input.border?.panes?.[0];
    return { ...s, clipWidth, clipHeight, itemWidth: pane?.w ?? clipWidth, itemHeight: pane?.h ?? clipHeight };
};

const sec = (frames: number): string => (frames / FPS).toFixed(6);

type Clip = { screen: number; frames: number; fullFrames: number; trim: number };

const chunkRun = (input: RenderPlanInput, s: Settings, k: number, clips: Clip[], plan: Pick<RenderPlan, "effects" | "transitions" | "images" | "captions" | "screens">, startFrames: number[], totalFrames: number, transitionFrames: number, isFirst: boolean, isLast: boolean): FfmpegRun => {
    const base = path.join(input.dir, `chunk${k}`);
    // Where this run's picture begins on the video's frame line: the first run at 0, the others after the part the run before already made (the transition into their first photo).
    const origin = isFirst ? 0 : startFrames[clips[0].screen] + transitionFrames;
    const args: string[] = ["-hide_banner", "-nostdin", "-loglevel", "warning", "-y"];
    const lines: string[] = [];
    // The pictures of the clips come first (a clip with two ovals has two inputs), the caption pictures after them.
    const panes = input.border?.panes;
    const itemsOf = (clip: Clip): number[] => plan.screens[clip.screen].flatMap((item) => (item === null ? [] : [item]));
    const firstInput: number[] = [];
    let inputs = 0;
    clips.forEach((clip) => {
        firstInput.push(inputs);
        for (const item of itemsOf(clip)) {
            args.push("-loop", "1", "-framerate", String(FPS), "-t", num((clip.fullFrames - 0.5) / FPS), "-i", plan.images[item].file);
            inputs++;
        }
    });
    // The fade of a caption: in after the transition into the photo, out before the next one.
    const captionFades = (caption: CaptionImage, clip: Clip): string[] => {
        if (!caption.fade) return [];
        const inStart = clip.screen === 0 ? 0.3 : transitionFrames / FPS;
        const outEnd = (startFrames[clip.screen + 1] - startFrames[clip.screen]) / FPS;
        return [`fade=t=in:st=${num(inStart)}:d=${CAPTION_FADE_SEC}:alpha=1`, `fade=t=out:st=${num(outEnd - CAPTION_FADE_SEC)}:d=${CAPTION_FADE_SEC}:alpha=1`];
    };
    clips.forEach((clip, q) => {
        const trim = clip.trim ? `,trim=start_frame=${clip.trim},setpts=PTS-STARTPTS` : "";
        const moveOf = (item: number, label: string): string => `[${label}]${motionFilter(MOTIONS[plan.effects[item]](plan.images[item].portrait), clip.fullFrames)},scale=${s.itemWidth}:${s.itemHeight}:flags=lanczos,setsar=1`;
        const captionOf = (item: number, label: string): string => {
            const caption = plan.captions.find((c) => c.index === item);
            if (!caption) return "";
            args.push("-loop", "1", "-framerate", String(FPS), "-t", num((clip.fullFrames - 0.5) / FPS), "-i", caption.file);
            lines.push(`[${inputs}:v]${["format=rgba", ...captionFades(caption, clip)].join(",")}[t${label}]`);
            return `t${label}`;
        };
        if (panes) {
            // Two ovals: each item moves in its own oval's size (its text on it, in the oval), then both are put on a black picture the size of the clip (the frame covers what is between).
            const [left, right] = plan.screens[clip.screen];
            const place = (item: number, input: number, side: "l" | "r"): void => {
                lines.push(`${moveOf(item, `${input}:v`)}[m${side}${q}]`);
                const text = captionOf(item, `${side}${q}`);
                if (text) {
                    inputs++;
                    lines.push(`[m${side}${q}][${text}]overlay=x=0:y=0:format=auto[${side}${q}]`);
                } else lines.push(`[m${side}${q}]null[${side}${q}]`);
            };
            place(left, firstInput[q], "l");
            lines.push(`[l${q}]pad=${s.clipWidth}:${s.clipHeight}:${panes[0].x}:${panes[0].y}:black[b${q}]`);
            if (right !== null) {
                place(right, firstInput[q] + 1, "r");
                lines.push(`[b${q}][r${q}]overlay=x=${panes[1].x}:y=${panes[1].y}:format=auto,format=yuv420p${trim},fps=${FPS}[c${q}]`);
            } else {
                lines.push(`[b${q}]format=yuv420p${trim},fps=${FPS}[c${q}]`);
            }
            return;
        }
        const item = plan.screens[clip.screen][0];
        const moved = `${motionFilter(MOTIONS[plan.effects[item]](plan.images[item].portrait), clip.fullFrames)},scale=${s.clipWidth}:${s.clipHeight}:flags=lanczos,setsar=1`;
        const caption = plan.captions.find((c) => c.index === item);
        if (!caption) {
            lines.push(`[${firstInput[q]}:v]${moved},format=yuv420p${trim},fps=${FPS}[c${q}]`);
            return;
        }
        // The text is laid over the moving photo and stands still; it is part of the clip, so the transitions treat it like the photo.
        args.push("-loop", "1", "-framerate", String(FPS), "-t", num((clip.fullFrames - 0.5) / FPS), "-i", caption.file);
        lines.push(`[${firstInput[q]}:v]${moved}[m${q}]`);
        lines.push(`[${inputs}:v]${["format=rgba", ...captionFades(caption, clip)].join(",")}[t${q}]`);
        const place = caption.placed ? { x: "0", y: "0" } : captionOverlayPlace(caption.position);
        lines.push(`[m${q}][t${q}]overlay=x=${place.x}:y=${place.y}:format=auto,format=yuv420p${trim},fps=${FPS}[c${q}]`);
        inputs++;
    });
    let current = "[c0]";
    for (let q = 1; q < clips.length; q++) {
        const offset = startFrames[clips[q].screen] - origin;
        const out = `[x${q}]`;
        lines.push(`${current}[c${q}]xfade=transition=${plan.transitions[clips[q].screen - 1]}:duration=${sec(transitionFrames)}:offset=${sec(offset)}${out}`);
        current = out;
    }
    const end = isLast ? totalFrames : startFrames[clips[clips.length - 1].screen] + transitionFrames;
    const frames = end - origin;
    const fadeFrames = Math.max(1, Math.min(Math.round(BLACK_FADE_SEC * FPS), Math.floor(totalFrames / 4)));
    const tail: string[] = [];
    if (input.border && input.backdrop) {
        current = backdropTail(input.border, input.backdrop, current, origin, args, lines, inputs);
    } else if (input.border) {
        // The clips are the size of the window: black around them, then the frame over everything, so it stands still through the transitions. The fades come after.
        const { window: w, file } = input.border;
        args.push("-loop", "1", "-framerate", String(FPS), "-i", file);
        lines.push(`${current}pad=${s.width}:${s.height}:${w.x}:${w.y}:black[padded]`);
        lines.push(`[padded][${inputs}:v]overlay=format=auto[framed]`);
        current = "[framed]";
    }
    if (isFirst) tail.push(`fade=t=in:start_frame=0:nb_frames=${fadeFrames}`);
    if (isLast) tail.push(`fade=t=out:start_frame=${frames - fadeFrames}:nb_frames=${fadeFrames}`);
    tail.push("format=yuv420p");
    lines.push(`${current}${tail.join(",")}[vout]`);
    const filterFile = `${base}.filter`;
    args.push(
        "-filter_complex_script", filterFile, "-map", "[vout]", "-an", "-frames:v", String(frames),
        "-c:v", "libx264", "-profile:v", "high", "-preset", s.preset, "-crf", String(s.crf), "-pix_fmt", "yuv420p", "-r", String(FPS),
        "-progress", "pipe:1", "-nostats", "-f", "mpegts", `${base}.ts`,
    );
    return { args, files: [{ path: filterFile, text: lines.join(";\n") + "\n" }], frames };
};

/** Where a scrolled layer starts so that it stands as if it had scrolled since the first frame of the video (`scroll` starts at 1 - pos and adds the speed each frame). */
const scrollStart = (origin: number, speed: number): string => {
    const p = -origin * speed;
    const start = Math.round((p - Math.floor(p)) * 1e6) / 1e6;
    return num(start >= 1 ? 0 : start);
};

/** A file name as a filter option: quoted for the option, then escaped for the graph. */
export const filterPath = (file: string): string => {
    const option = `'${file.replace(/\\/g, "\\\\").replace(/'/g, "'\\''")}'`;
    return option.replace(/[\\'[\],;]/g, (c) => `\\${c}`);
};

/** A looping video read from the point the video's frame line has reached at `origin` (a seek half a frame early keeps exactly that frame). */
const loopInput = (args: string[], file: string, loopSec: number, origin: number): void => {
    const offset = origin % Math.round(loopSec * FPS);
    args.push("-stream_loop", "-1", ...(offset > 0 ? ["-ss", num((offset - 0.5) / FPS)] : []), "-i", file);
};

/**
 * The picture of a run with a backdrop: the backdrop, the layers behind, the clips cut to the window, the frame (see-through outside), the layers in
 * front. Returns the label of the result; `inputs` is the number of inputs before these.
 */
const backdropTail = (border: NonNullable<RenderPlanInput["border"]>, backdrop: RenderBackdrop, clips: string, origin: number, args: string[], lines: string[], inputs: number): string => {
    const { window: w, file: frameFile } = border;
    // Frame n at n/FPS exactly (in a time base of 1/FPS: a picture's own, 1/25, would round the times and repeat or skip frames).
    const fromZero = `settb=1/${FPS},setpts=N`;
    // A picture that stands still: read and converted once inside the graph, then repeated. (A looped input is read as fast as ffmpeg can and its
    // frames pile up in memory while the photos are made: 17 GB for rain at 1080.)
    const still = (file: string, chain: string, label: string): void => {
        lines.push(`movie=${filterPath(file)},${chain},loop=loop=-1:size=1,${fromZero}${label}`);
    };
    let n = inputs;
    const { background } = backdrop;
    if (background.loopSec) {
        loopInput(args, background.file, background.loopSec, origin);
        lines.push(`[${n++}:v]${fromZero},format=yuv420p[bd0]`);
    } else still(background.file, "format=yuv420p", "[bd0]");
    let current = "[bd0]";
    let step = 0;
    const lay = (over: string, extra = ""): void => {
        step++;
        lines.push(`${current}${over}overlay=format=auto${extra}[bd${step}]`);
        current = `[bd${step}]`;
    };
    const layerLabels = backdrop.layers.map((layer, i) => {
        still(layer.file, "format=yuva420p", `,scroll=v=${num(layer.v)}:h=${num(layer.h)}:vpos=${scrollStart(origin, layer.v)}:hpos=${scrollStart(origin, layer.h)}[ly${i}]`);
        return `[ly${i}]`;
    });
    const near = (): void => {
        if (!backdrop.near) return;
        const { colour, matte, loopSec } = backdrop.near;
        loopInput(args, colour, loopSec, origin);
        lines.push(`[${n++}:v]${fromZero},format=rgba[nc]`);
        loopInput(args, matte, loopSec, origin);
        lines.push(`[${n++}:v]${fromZero},format=gray[nm]`);
        lines.push("[nc][nm]alphamerge[near]");
        step++;
        // Only the RGB path of overlay gets premultiplied alpha right (ffmpeg 7.0: the YUV ones come out too dark).
        lines.push(`${current}[near]overlay=alpha=premultiplied:format=rgb[bd${step}]`);
        current = `[bd${step}]`;
    };
    backdrop.layers.forEach((layer, i) => !layer.front && lay(layerLabels[i]));
    if (!backdrop.near?.front) near();
    // The clips (black between two ovals) get the window's shape as alpha, so only the window shows them.
    still(backdrop.mask, `format=gray,crop=${w.w}:${w.h}:${w.x}:${w.y}`, "[wm]");
    lines.push(`${clips}format=yuva420p[cr];[cr][wm]alphamerge[ph]`);
    lay("[ph]", `:x=${w.x}:y=${w.y}`);
    still(frameFile, "format=yuva420p", "[fr]");
    lay("[fr]");
    backdrop.layers.forEach((layer, i) => layer.front && lay(layerLabels[i]));
    if (backdrop.near?.front) near();
    if (backdrop.light) {
        loopInput(args, backdrop.light.file, backdrop.light.loopSec, origin);
        lines.push(`[${n++}:v]${fromZero},format=gbrp[lt]`);
        step++;
        lines.push(`${current}format=gbrp[lc];[lc][lt]blend=all_mode=multiply:shortest=1[bd${step}]`);
        current = `[bd${step}]`;
    }
    return current;
};

/** The sound of the video as one filter graph: the song list in order, looped as the timing says, crossfaded at every join, the end faded when the timing says. */
const audioFilter = (input: RenderPlanInput): { text: string; inputs: string[] } | null => {
    const { timing, songs } = input;
    if (timing.music === "none" || songs.length === 0) return null;
    const secs = songs.map((s) => s.durationSec);
    const { starts, totalSec } = songLayout(secs, AUDIO_CROSSFADE_SEC);
    const join = overlapSec(secs[secs.length - 1], secs[0], AUDIO_CROSSFADE_SEC);
    const period = totalSec - join;
    const passes = timing.music === "loops" ? timing.loopPoints.length + 1 : 1;
    const length = timing.lengthSec;
    type Piece = { song: number; start: number; fadeIn: number; fadeOut: number };
    const pieces: Piece[] = [];
    for (let p = 0; p < passes; p++) {
        secs.forEach((_, k) => {
            const start = p * period + starts[k];
            if (start >= length - 0.001) return;
            const fadeIn = p === 0 && k === 0 ? 0 : k > 0 ? overlapSec(secs[k - 1], secs[k], AUDIO_CROSSFADE_SEC) : join;
            const fadeOut = k < secs.length - 1 ? overlapSec(secs[k], secs[k + 1], AUDIO_CROSSFADE_SEC) : p < passes - 1 ? join : 0;
            pieces.push({ song: k, start, fadeIn, fadeOut });
        });
    }
    const used = [...new Set(pieces.map((p) => p.song))];
    const inputs = used.map((k) => songs[k].file);
    const lines: string[] = [];
    used.forEach((song, i) => {
        const count = pieces.filter((p) => p.song === song).length;
        const labels = Array.from({ length: count }, (_, c) => `[s${i}_${c}]`);
        const prepared = `[${i + 1}:a]aresample=44100,aformat=sample_fmts=fltp:channel_layouts=stereo`;
        lines.push(count === 1 ? `${prepared}${labels[0]}` : `${prepared},asplit=${count}${labels.join("")}`);
    });
    const seen = new Map<number, number>();
    const mixed: string[] = [];
    pieces.forEach((piece, n) => {
        const i = used.indexOf(piece.song);
        const c = seen.get(piece.song) ?? 0;
        seen.set(piece.song, c + 1);
        const dur = songs[piece.song].durationSec;
        const chain = [`atrim=0:${num(dur)}`, "asetpts=PTS-STARTPTS"];
        if (songs[piece.song].gainDb) chain.push(`volume=${num(songs[piece.song].gainDb)}dB`);
        if (piece.fadeIn > 0) chain.push(`afade=t=in:st=0:d=${num(piece.fadeIn)}`);
        if (piece.fadeOut > 0) chain.push(`afade=t=out:st=${num(dur - piece.fadeOut)}:d=${num(piece.fadeOut)}`);
        const ms = Math.round(piece.start * 1000);
        if (ms > 0) chain.push(`adelay=${ms}|${ms}`);
        lines.push(`[s${i}_${c}]${chain.join(",")}[p${n}]`);
        mixed.push(`[p${n}]`);
    });
    // amix leaves gaps in the timestamps, which would put the fade in the wrong place: they are counted again from the samples.
    const tail: string[] = ["asetpts=N/SR/TB"];
    if (timing.fadeStartSec !== null) tail.push(`afade=t=out:st=${num(timing.fadeStartSec)}:d=${num(length - timing.fadeStartSec)}`);
    // The sound is never shorter than the picture, and never longer.
    tail.push(`apad=whole_dur=${num(length)}`, `atrim=0:${num(length)}`);
    lines.push(`${mixed.join("")}${mixed.length > 1 ? `amix=inputs=${mixed.length}:normalize=0:duration=longest,` : ""}${tail.join(",")}[aout]`);
    return { text: lines.join(";\n") + "\n", inputs };
};

export const buildRenderPlan = (input: RenderPlanInput): RenderPlan => {
    const s = settingsOf(input);
    const screens = input.border?.panes ? pairScreens(input.items) : input.items.map((_, i): Screen => [i, null]);
    const n = screens.length;
    const slot = input.timing.slotSec;
    const plainFade = slot < MIN_MOTION_SLOT_SEC;
    const transitionFrames = Math.max(2, Math.round(Math.min(MAX_TRANSITION_SEC, slot / 3) * FPS));
    // Every start is rounded on its own, so the video is as long as n slots whatever the slot is.
    const startFrames = Array.from({ length: n + 1 }, (_, i) => Math.round(i * slot * FPS));
    const totalFrames = startFrames[n];
    const slotFrames = (i: number) => startFrames[i + 1] - startFrames[i];

    const effects = pickEffects(input.seed, input.items, plainFade);
    const transitions = pickTransitions(input.seed, Math.max(0, n - 1), plainFade);
    const images: FrameImage[] = input.items.map((photo, index) => {
        const fit = !photo.portrait && !!photo.fit;
        // A card that stands still needs no room around the frame.
        const factor = photo.card ? (effects[index] === "still" ? 1 : LANDSCAPE_CANVAS) : photo.portrait ? PORTRAIT_ZOOM : LANDSCAPE_CANVAS;
        const prefix = photo.card ? "k" : photo.portrait ? "c" : fit ? "f" : "p";
        return { index, portrait: photo.portrait, fit, card: !!photo.card, file: path.join(input.dir, `${prefix}${index}.jpg`), maxWidth: even(s.itemWidth * factor), maxHeight: even(s.itemHeight * factor) };
    });

    // A caption fades only when the photo is on long enough to show it fully between the transitions; the pick follows the position (every photo draws one number).
    const captionRnd = mulberry32((input.seed ^ 0x7f4a7c15) >>> 0);
    const captions: CaptionImage[] = [];
    input.items.forEach((item, index) => {
        const pick = captionRnd();
        if (!item.caption) return;
        const hold = slot - transitionFrames / FPS - 2 * CAPTION_FADE_SEC;
        captions.push({ index, file: path.join(input.dir, `t${index}.png`), fade: pick < 0.5 && !plainFade && hold >= CAPTION_MIN_HOLD_SEC, position: item.caption.position, placed: !!input.border?.window.round });
    });

    const chunks: FfmpegRun[] = [];
    const perChunk = chunkPhotos(input.mode, input.outputHeight);
    const partial = { effects, transitions, images, captions, screens };
    for (let first = 0, k = 0; first < n; first += perChunk, k++) {
        const last = Math.min(n - 1, first + perChunk - 1);
        const isLast = last === n - 1;
        const clips: Clip[] = [];
        for (let j = first; j <= last; j++) {
            const frames = j === n - 1 ? slotFrames(j) : slotFrames(j) + transitionFrames;
            const trim = k > 0 && j === first ? transitionFrames : 0;
            clips.push({ screen: j, frames: frames - trim, fullFrames: frames, trim });
        }
        // The transition into the next run's first photo belongs to this run: its first frames are the tail clip.
        if (!isLast) clips.push({ screen: last + 1, frames: transitionFrames, fullFrames: last + 1 === n - 1 ? slotFrames(last + 1) : slotFrames(last + 1) + transitionFrames, trim: 0 });
        chunks.push(chunkRun(input, s, k, clips.map((c) => ({ ...c, frames: c.frames })), partial, startFrames, totalFrames, transitionFrames, k === 0, isLast));
    }

    const listFile = path.join(input.dir, "list.txt");
    const list = chunks.map((_, k) => `file '${path.join(input.dir, `chunk${k}.ts`).replace(/'/g, "'\\''")}'`).join("\n") + "\n";
    const audio = audioFilter(input);
    const args = ["-hide_banner", "-nostdin", "-loglevel", "warning", "-y", "-f", "concat", "-safe", "0", "-i", listFile];
    const files = [{ path: listFile, text: list }];
    if (audio) {
        const audioFile = path.join(input.dir, "audio.filter");
        files.push({ path: audioFile, text: audio.text });
        for (const song of audio.inputs) args.push("-i", song);
        args.push("-filter_complex_script", audioFile, "-map", "0:v", "-map", "[aout]", "-c:v", "copy", "-c:a", "aac", "-b:a", s.audioBitrate);
    } else {
        args.push("-map", "0:v", "-c:v", "copy", "-an");
    }
    args.push("-movflags", "+faststart", "-progress", "pipe:1", "-nostats", input.outFile);

    return { width: s.width, height: s.height, clipWidth: s.clipWidth, clipHeight: s.clipHeight, itemWidth: s.itemWidth, itemHeight: s.itemHeight, screens, totalFrames, effects, transitions, images, captions, chunks, final: { args, files, frames: totalFrames } };
};
