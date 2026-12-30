import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { ChildProcess, spawn } from "child_process";
import { randomUUID } from "crypto";
import { mkdir, rename, rm } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { FlashbackBackdrop, FlashbackBackdropId, flashbackBorderKey } from "@pic/common";
import { picConfig } from "../pic.config";
import { BorderSpec, ensureBorderClearFiles, writeAtomic, yieldToLoop } from "./flashback-border";
import { fileExists } from "./flashback-files";
import { FPS, RenderBackdrop, filterPath } from "./flashback-render-plan";

/**
 * What fills the area outside the frame of a Flashback ("backdrop"). Everything is drawn by code, once, and kept as files under the render dir.
 * Still ones: the three walls (with the frame's hanging shadow), snow and rain (three layers that ffmpeg scrolls at different speeds, over a still
 * background). Loops: aurora, fireflies, bokeh, dapple, leaves, petals (drawn frame by frame, encoded to a looping H.264 file).
 * Sizes follow the video: a picture 1080 high is the design, other sizes scale from it.
 */

/** Change this when a look changes: drawn images are kept on disk under this name. */
export const BACKDROP_VERSION = 2;
const DESIGN_H = 1080;

export type StillBackdropId = Extract<FlashbackBackdropId, "snow" | "rain" | "wall-plaster" | "wall-green" | "wall-stripes">;
export const isStillBackdrop = (id: FlashbackBackdropId): id is StillBackdropId => id === "snow" || id === "rain" || id.startsWith("wall-");

/** The files a still backdrop is made of: a background W x H, and layers (far to near) that fall / scroll over it. */
export type BackdropFiles = { background: string; layers: string[] };

const clamp255 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const smooth = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
/** A seeded random, so every draw of a backdrop gives the same picture. */
const seeded = (seed: number): (() => number) => {
    let s = seed;
    return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
};

const png = (data: Buffer, w: number, h: number, channels: 1 | 3 | 4): Promise<Buffer> => sharp(data, { raw: { width: w, height: h, channels } }).png().toBuffer();

// ---------- Value noise, for plaster and paper ----------
const NOISE_SIZE = 256;
const makeNoise = (rnd: () => number): ((x: number, y: number, octaves: number) => number) => {
    const grid = Float32Array.from({ length: NOISE_SIZE * NOISE_SIZE }, () => rnd());
    const at = (i: number, j: number): number => grid[(((j % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE) * NOISE_SIZE + (((i % NOISE_SIZE) + NOISE_SIZE) % NOISE_SIZE)];
    const value = (x: number, y: number): number => {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const fx = x - xi;
        const fy = y - yi;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        return (at(xi, yi) * (1 - sx) + at(xi + 1, yi) * sx) * (1 - sy) + (at(xi, yi + 1) * (1 - sx) + at(xi + 1, yi + 1) * sx) * sy;
    };
    return (x, y, octaves) => {
        let sum = 0;
        let amp = 0.5;
        let freq = 1;
        for (let i = 0; i < octaves; i++) {
            sum += amp * value(x * freq, y * freq);
            amp *= 0.5;
            freq *= 2;
        }
        return sum;
    };
};

// ---------- Walls ----------
type WallLook = { base: number[]; grain: number; blotch: number; trowel: number; stripe?: number[] };
const WALLS: Record<"wall-plaster" | "wall-green" | "wall-stripes", WallLook> = {
    "wall-plaster": { base: [222, 212, 196], grain: 22, blotch: 7, trowel: 12 },
    "wall-green": { base: [38, 56, 52], grain: 9, blotch: 3, trowel: 5 }, // deep green-grey painted wall, gallery look
    "wall-stripes": { base: [214, 206, 180], grain: 10, blotch: 5, trowel: 0, stripe: [150, 160, 130] }, // faded vintage wallpaper
};

/** The wall as raw RGB of W x H, lit softly from above left, corners falling off. Texture sizes are in design pixels. */
const drawWall = async (look: WallLook, W: number, H: number): Promise<Buffer> => {
    const s = H / DESIGN_H;
    const fbm = makeNoise(seeded(777));
    const out = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) {
        if (y % 16 === 15) await yieldToLoop();
        for (let x = 0; x < W; x++) {
            const u = x / s;
            const v = y / s;
            let c = [...look.base];
            if (look.stripe) {
                // 64 px period: wide stripe, gap, thin pin stripe; soft edges
                const p = u % 64;
                const k = smooth(0, 2, p) * (1 - smooth(26, 28, p)) + 0.6 * smooth(40, 41, p) * (1 - smooth(43, 44, p));
                c = c.map((val, i) => val + (look.stripe![i] - val) * k * 0.75);
            }
            const blotch = (fbm(u / 700, v / 700, 3) - 0.5) * look.blotch;
            const grain = (fbm(u / 1.5, v / 1.5, 2) - 0.5) * look.grain + (fbm(u / 40 + 50, v / 18, 3) - 0.5) * look.trowel; // trowel strokes: stretched sideways
            const lx = (x - W * 0.45) / W;
            const ly = (y + H * 0.15) / H;
            const light = 0.72 + 0.33 * Math.exp(-(lx * lx * 1.6 + ly * ly));
            const k = (y * W + x) * 3;
            for (let i = 0; i < 3; i++) out[k + i] = clamp255((c[i] + blotch + grain) * light * (i === 2 ? 0.96 : 1));
        }
    }
    return out;
};

/** The wall with the frame's shadow on it: big and soft, down and right, from the frame's shape. */
const drawWallWithFrame = async (id: keyof typeof WALLS, border: BorderSpec, W: number, H: number): Promise<Buffer> => {
    const s = H / DESIGN_H;
    const wall = await drawWall(WALLS[id], W, H);
    const { frame } = await ensureBorderClearFiles(border, W, H);
    const rgba = await sharp(frame).ensureAlpha().raw().toBuffer();
    const dx = Math.round(14 * s);
    const dy = Math.round(22 * s);
    const shape = Buffer.alloc(W * H);
    for (let y = dy; y < H; y++) for (let x = dx; x < W; x++) shape[y * W + x] = rgba[((y - dy) * W + (x - dx)) * 4 + 3] > 200 ? 255 : 0;
    const blurred = await sharp(shape, { raw: { width: W, height: H, channels: 1 } }).blur(18 * s).extractChannel(0).raw().toBuffer(); // blur returns 3 channels otherwise
    for (let k = 0; k < W * H; k++) {
        const f = 1 - 0.55 * (blurred[k] / 255);
        wall[k * 3] *= f;
        wall[k * 3 + 1] *= f;
        wall[k * 3 + 2] *= f;
    }
    return png(wall, W, H, 3);
};

// ---------- Snow and rain ----------
/** Night background for snow: deep blue, a little lighter low down (as if lit from a town far away). */
const drawNight = async (W: number, H: number): Promise<Buffer> => {
    const rnd = seeded(12345);
    const out = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++) {
        if (y % 16 === 15) await yieldToLoop();
        const t = y / H;
        const c = [10 + 22 * t * t, 18 + 28 * t * t, 38 + 34 * t * t];
        for (let x = 0; x < W; x++) {
            const n = (rnd() - 0.5) * 2; // dither, against banding
            const k = (y * W + x) * 3;
            out[k] = clamp255(c[0] + n);
            out[k + 1] = clamp255(c[1] + n);
            out[k + 2] = clamp255(c[2] + n);
        }
    }
    return png(out, W, H, 3);
};

/** Soft blobs on a small canvas, blurred and upscaled: a blurry background (distant lights). */
const blobBackground = async (W: number, H: number, rnd: () => number, base: (t: number) => number[], blobs: { x: number; y: number; r: number; a: number; c: number[] }[], blur: number): Promise<Buffer> => {
    const w = 480;
    const h = 270;
    const small = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const [r0, g0, b0] = base(y / h);
            let r = r0;
            let g = g0;
            let b = b0;
            for (const bl of blobs) {
                const d = Math.hypot(x - bl.x * w, (y - bl.y * h) * 1.1) / (bl.r * w);
                const a = bl.a * (1 - smooth(0.6, 1, d));
                r += (bl.c[0] - r) * a;
                g += (bl.c[1] - g) * a;
                b += (bl.c[2] - b) * a;
            }
            const k = (y * w + x) * 3;
            small[k] = clamp255(r);
            small[k + 1] = clamp255(g);
            small[k + 2] = clamp255(b);
        }
    const img = await sharp(small, { raw: { width: w, height: h, channels: 3 } }).blur(blur).resize(W, H, { kernel: "cubic" }).raw().toBuffer();
    for (let i = 0; i < img.length; i++) img[i] = clamp255(img[i] + (rnd() - 0.5) * 3); // dither
    return png(img, W, H, 3);
};

/** One layer of flakes: soft gaussian dots, drawn wrapped in x and y, so the layer tiles without a seam when scrolled. */
const snowLayer = async (W: number, H: number, rnd: () => number, count: number, rMin: number, rMax: number, alpha: number): Promise<Buffer> => {
    const s = H / DESIGN_H;
    const a = new Float32Array(W * H);
    for (let i = 0; i < count; i++) {
        if (i % 100 === 99) await yieldToLoop();
        const cx = rnd() * W;
        const cy = rnd() * H;
        const r = (rMin + (rMax - rMin) * rnd() ** 2) * s;
        const al = alpha * (0.6 + 0.4 * rnd());
        const R = Math.ceil(r * 2.2);
        for (let dy = -R; dy <= R; dy++)
            for (let dx = -R; dx <= R; dx++) {
                const v = al * Math.exp(-(dx * dx + dy * dy) / (r * r));
                if (v < 0.004) continue;
                const x = (((Math.floor(cx) + dx) % W) + W) % W;
                const y = (((Math.floor(cy) + dy) % H) + H) % H;
                const k = y * W + x;
                a[k] = 1 - (1 - a[k]) * (1 - v);
            }
    }
    return whiteLayer(a, W, H, [255, 255, 255]);
};

/** Streaks slanting the way they fall (down and a little left), seamless; ffmpeg scrolls them fast. */
const rainLayer = async (W: number, H: number, rnd: () => number, count: number, lenMin: number, lenMax: number, alpha: number, width: number): Promise<Buffer> => {
    const s = H / DESIGN_H;
    const slant = -0.2; // dx per dy
    const half = Math.round(width * s);
    const a = new Float32Array(W * H);
    for (let i = 0; i < count; i++) {
        if (i % 100 === 99) await yieldToLoop();
        const x0 = rnd() * W;
        const y0 = rnd() * H;
        const len = (lenMin + (lenMax - lenMin) * rnd()) * s;
        const al = alpha * (0.5 + 0.5 * rnd());
        for (let step = 0; step < len; step++) {
            const fade = Math.sin((Math.PI * step) / len); // thin at both ends
            const y = Math.floor(y0 + step);
            const xc = x0 + slant * step;
            for (let dx = -half; dx <= half; dx++) {
                const x = Math.round(xc) + dx;
                const cov = Math.max(0, 1 - Math.abs(x - xc) / (half + 0.5));
                const k = (((y % H) + H) % H) * W + (((x % W) + W) % W);
                a[k] = 1 - (1 - a[k]) * (1 - al * fade * cov);
            }
        }
    }
    return whiteLayer(a, W, H, [215, 225, 235]);
};

/** A single colour with the given coverage as alpha: RGBA PNG. */
const whiteLayer = (coverage: Float32Array, W: number, H: number, colour: number[]): Promise<Buffer> => {
    const out = Buffer.alloc(W * H * 4);
    for (let k = 0; k < W * H; k++) {
        out[k * 4] = colour[0];
        out[k * 4 + 1] = colour[1];
        out[k * 4 + 2] = colour[2];
        out[k * 4 + 3] = clamp255(coverage[k] * 255);
    }
    return png(out, W, H, 4);
};

// ---------- Files ----------
const backdropDir = (): string => path.join(picConfig.renderDir, "backdrops");
const fileName = (name: string, W: number, H: number): string => path.join(backdropDir(), `v${BACKDROP_VERSION}-${name}-${W}x${H}.png`);

/** Draws the file if it is not there yet (two draws at once give the same bytes, the last rename wins). */
const ensureFile = async (file: string, draw: () => Promise<Buffer>): Promise<string> => {
    if (await fileExists(file)) return file;
    await mkdir(path.dirname(file), { recursive: true });
    await writeAtomic(file, await draw());
    return file;
};

/**
 * The files of a still backdrop for a video of W x H, drawn the first time and then reused. A wall also depends on the frame (its hanging shadow),
 * so it is kept per frame shape / material / mat.
 */
export const ensureBackdropFiles = async (backdrop: FlashbackBackdrop & { id: StillBackdropId }, border: BorderSpec, W: number, H: number): Promise<BackdropFiles> => {
    const { id } = backdrop;
    if (id === "wall-plaster" || id === "wall-green" || id === "wall-stripes") {
        const background = await ensureFile(fileName(`${id}-${flashbackBorderKey(border)}`, W, H), () => drawWallWithFrame(id, border, W, H));
        return { background, layers: [] };
    }
    if (id === "snow") {
        const background = await ensureFile(fileName("snow-bg", W, H), () => drawNight(W, H));
        // Every layer has its own seed, so a layer drawn later (the others kept) is the same as if all were drawn together.
        const specs = [
            ["far", 101, 900, 0.7, 1.4, 0.55],
            ["mid", 102, 320, 1.4, 2.8, 0.75],
            ["near", 103, 70, 3, 6, 0.85],
        ] as const;
        const layers: string[] = [];
        for (const [name, seed, count, rMin, rMax, alpha] of specs) layers.push(await ensureFile(fileName(`snow-${name}`, W, H), () => snowLayer(W, H, seeded(seed), count, rMin, rMax, alpha)));
        return { background, layers };
    }
    const background = await ensureFile(fileName("rain-bg", W, H), () => {
        // grey dusk, faint warm window lights far away, low mist
        const rnd = seeded(9001);
        const blobs = Array.from({ length: 14 }, () => ({ x: rnd(), y: 0.62 + 0.3 * rnd(), r: 0.015 + 0.02 * rnd(), a: 0.35 + 0.25 * rnd(), c: [220, 170, 105] }));
        return blobBackground(W, H, seeded(4242), (t) => [60 + 25 * t, 68 + 22 * t, 78 + 15 * t], blobs, 7);
    });
    const specs = [
        ["far", 201, 900, 25, 45, 0.22, 0],
        ["mid", 202, 420, 45, 80, 0.3, 1],
        ["near", 203, 110, 90, 150, 0.35, 1],
    ] as const;
    const layers: string[] = [];
    for (const [name, seed, count, lenMin, lenMax, alpha, width] of specs) layers.push(await ensureFile(fileName(`rain-${name}`, W, H), () => rainLayer(W, H, seeded(seed), count, lenMin, lenMax, alpha, width)));
    return { background, layers };
};

// =====================================================================================================================
// Loops
// =====================================================================================================================

export type LoopBackdropId = Extract<FlashbackBackdropId, "aurora" | "fireflies" | "bokeh" | "dapple" | "leaves" | "petals">;
export const isLoopBackdrop = (id: FlashbackBackdropId): id is LoopBackdropId => !isStillBackdrop(id);

/**
 * A loop backdrop as files. `loop` (all but dapple) is an opaque video of the whole background (W x H, `loopSec` long, last frame runs into the first);
 * play it with `-stream_loop -1 -ss <start>`. `front` (leaves and petals only) is the near layer: a colour video and a matte video (alphamerge them).
 * The colour is premultiplied (black where the matte is clear): lay it on with `overlay=alpha=premultiplied`. `light` (dapple only): the plaster wall
 * `wall` (a picture) and a looping light video `file`, white in the window, multiplied over the whole picture, frame included.
 */
export type LoopBackdropFiles = { loop?: string; loopSec: number; front?: { colour: string; matte: string }; light?: { file: string; wall: string } };

const LOOP_SEC: Record<LoopBackdropId, number> = { aurora: 20, fireflies: 12, bokeh: 24, dapple: 12, leaves: 12, petals: 12 };
const TAU = Math.PI * 2;

/** Loops are drawn at 1080 high at most and scaled up by ffmpeg for a bigger video (they are soft, and a 4K draw would take minutes). */
const drawSize = (W: number, H: number): { dW: number; dH: number; s: number } => {
    const dH = Math.min(H, DESIGN_H);
    return { dW: Math.round((W * dH) / H), dH, s: dH / DESIGN_H };
};

type LoopOutput = { label: string; file: string; pixFmt: string };
/** Told the ffmpeg that encodes a loop, so a render that is cancelled (or a server that stops) can kill it. */
export type OnChild = (child: ChildProcess) => void;

/** Runs ffmpeg with the drawn frames piped in as raw video, and writes each output (H.264, a whole number of frames). */
const encodeLoop = async (job: { frames: number; width: number; height: number; pixFmt: "rgb24" | "rgba"; filter: string; outputs: LoopOutput[] }, draw: (f: number) => Promise<Buffer> | Buffer, onChild?: OnChild): Promise<void> => {
    const args = ["-n", "10", "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-filter_complex_threads", "1", "-f", "rawvideo", "-pix_fmt", job.pixFmt, "-s", `${job.width}x${job.height}`, "-r", String(FPS), "-i", "-", "-filter_complex", job.filter];
    for (const o of job.outputs) args.push("-map", `[${o.label}]`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-threads", "2", "-pix_fmt", o.pixFmt, "-r", String(FPS), "-frames:v", String(job.frames), "-f", "mp4", o.file);
    const child = spawn("nice", args, { stdio: ["pipe", "ignore", "pipe"] });
    onChild?.(child);
    let errors = "";
    child.stderr.on("data", (chunk: Buffer) => (errors = (errors + chunk.toString()).slice(-2000)));
    child.stdin.on("error", () => undefined); // ffmpeg stopped early: its exit code says why
    const done = new Promise<void>((resolve, reject) => {
        child.on("error", reject);
        child.on("close", (code) => (code === 0 ? resolve() : reject(new AppErrorV2({ code: ErrorCodes.INTERNAL_SERVER_ERROR, message: `ffmpeg stopped with code ${code}: ${errors.trim()}` }))));
    });
    done.catch(() => undefined);
    try {
        for (let f = 0; f < job.frames; f++) {
            await yieldToLoop();
            const frame = await draw(f);
            if (!child.stdin.writable) break;
            await new Promise<void>((resolve) => child.stdin.write(frame, () => resolve()));
        }
        child.stdin.end();
    } catch (error) {
        child.kill();
        throw error;
    }
    await done;
};

const loopDir = (): string => backdropDir();
const loopFile = (name: string, W: number, H: number): string => path.join(loopDir(), `v${BACKDROP_VERSION}-${name}-${W}x${H}.mp4`);
const tmpName = (file: string): string => `${file}.${randomUUID()}.tmp.mp4`;

/** Encodes into temporary names and renames them when all are done (the first file is the one that says "everything is there"). */
const encodeAtomic = async (files: string[], run: (tmp: string[]) => Promise<void>): Promise<void> => {
    await mkdir(loopDir(), { recursive: true });
    const tmp = files.map(tmpName);
    try {
        await run(tmp);
        for (let i = files.length - 1; i >= 0; i--) await rename(tmp[i], files[i]);
    } catch (error) {
        await Promise.all(tmp.map((t) => rm(t, { force: true })));
        throw error;
    }
};

const SCALE = (W: number, H: number): string => `scale=${W}:${H}:flags=bicubic`;

/**
 * A still picture inside a loop's filter graph, read once and repeated, on the same frame line as the drawn frames. (A `-loop 1` input is read as fast
 * as ffmpeg can while the drawing is slow, and its frames pile up in memory: 800 MB instead of 300 MB for dapple's light at 1080.)
 */
const stillIn = (file: string, chain: string, label: string): string => `movie=${filterPath(file)},${chain},loop=loop=-1:size=1,settb=1/${FPS},setpts=N[${label}];`;

// ---------- Aurora ----------
/** Northern lights: night sky, stars, a spruce treeline (full size, sharp) and aurora curtains (half size, soft). Every movement is a whole number of cycles per loop. */
const auroraDraw = (dW: number, dH: number, s: number): ((f: number, frames: number) => Promise<Buffer>) => {
    const w = Math.round(dW / 2);
    const h = Math.round(dH / 2);
    const rnd = seeded(4242);
    const sky = new Float32Array(dW * dH * 3);
    for (let y = 0; y < dH; y++) {
        const t = y / dH;
        for (let x = 0; x < dW; x++) {
            const k = (y * dW + x) * 3;
            sky[k] = 0.02 + 0.03 * t;
            sky[k + 1] = 0.03 + 0.06 * t;
            sky[k + 2] = 0.08 + 0.08 * t;
        }
    }
    const stars = Math.round(1100 * s * s);
    for (let i = 0; i < stars; i++) {
        const x = Math.floor(rnd() * dW);
        const y = Math.floor(rnd() * dH * 0.85);
        const b = 0.25 + 0.75 * rnd() ** 3;
        const big = rnd() < 0.08;
        for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
                const xx = x + dx;
                const yy = y + dy;
                if (xx < 0 || yy < 0 || xx >= dW || yy >= dH) continue;
                const f = dx === 0 && dy === 0 ? 1 : big ? 0.35 : 0;
                const k = (yy * dW + xx) * 3;
                for (let c = 0; c < 3; c++) sky[k + c] = Math.min(1, sky[k + c] + b * f * (c === 2 ? 1 : 0.92));
            }
    }
    // Spruce treeline: stacked narrow triangles with ragged edges, two rows (the back row a little lighter).
    const tree = new Float32Array(dW * dH);
    const spruce = (x0: number, base: number, ht: number, wd: number, val: number): void => {
        for (let y = 0; y < ht; y++) {
            const t = y / ht;
            const tier = (t * 7) % 1; // branch tiers: wider at each tier's bottom
            const half = wd * (1 - t) * (0.55 + 0.45 * (1 - tier)) * (0.85 + 0.3 * rnd()) + 1;
            const yy = Math.round(base - y);
            if (yy < 0 || yy >= dH) continue;
            for (let x = Math.floor(x0 - half); x <= Math.ceil(x0 + half); x++) {
                if (x < 0 || x >= dW) continue;
                const cov = Math.max(0, Math.min(1, half + 0.5 - Math.abs(x - x0)));
                tree[yy * dW + x] = Math.max(tree[yy * dW + x], cov * val);
            }
        }
    };
    for (let x = 0; x < dW; x += (6 + rnd() * 14) * s) spruce(x, dH - 40 * s, (70 + 110 * rnd()) * s, (14 + 12 * rnd()) * s, 0.6);
    for (let x = 0; x < dW; x += (10 + rnd() * 22) * s) spruce(x, dH + 10 * s, (110 + 170 * rnd()) * s, (22 + 16 * rnd()) * s, 1);
    for (let y = Math.round(dH - 40 * s); y < dH; y++) for (let x = 0; x < dW; x++) tree[y * dW + x] = Math.max(tree[y * dW + x], 0.6);

    // A curtain: its bottom edge waves; rays (bright vertical streaks) shimmer along it; light fades upwards, green -> purple.
    const curtains = [
        { base: 0.5, amp: [0.045, 0.022], kx: [1.1, 5.5], mt: [1, 2], ph: [0.3, 1.9], len: 0.22, gain: 1.0, slant: 0.25 },
        { base: 0.36, amp: [0.035, 0.02], kx: [0.9, 4.2], mt: [1, 3], ph: [2.2, 0.7], len: 0.16, gain: 0.6, slant: -0.2 },
    ];
    const rays = Array.from({ length: 14 }, (_, i) => ({ k: 4 + i * 2.7 + rnd() * 2, m: 1 + Math.floor(rnd() * 4) * (rnd() < 0.5 ? -1 : 1), ph: rnd() * TAU, a: 0.5 + rnd() }));
    const rayNorm = rays.reduce((sum, r) => sum + r.a, 0);
    const aur = new Float32Array(w * h * 3);
    const half = Buffer.alloc(w * h * 3);
    const out = Buffer.alloc(dW * dH * 3);
    const drawAurora = (t: number): void => {
        aur.fill(0);
        const pulse = 0.8 + 0.2 * Math.sin(TAU * t + 1.0);
        for (const c of curtains) {
            for (let x = 0; x < w; x++) {
                const u = x / w;
                const edge = h * (c.base + c.amp[0] * Math.sin(TAU * (c.kx[0] * u) + TAU * c.mt[0] * t + c.ph[0]) + c.amp[1] * Math.sin(TAU * (c.kx[1] * u) + TAU * c.mt[1] * t + c.ph[1]));
                let r = 0;
                for (const ry of rays) r += ry.a * (0.5 + 0.5 * Math.sin(TAU * ry.k * u + TAU * ry.m * t + ry.ph));
                r /= rayNorm;
                // along the curtain: fades out fully in places, so it breaks up instead of spanning the sky
                const s1 = 0.5 + 0.5 * Math.sin(TAU * 0.8 * u + TAU * t + c.ph[0] * 2);
                const s2 = 0.5 + 0.5 * Math.sin(TAU * 1.7 * u - TAU * 2 * t + c.ph[1]);
                const along = smooth(0.15, 0.75, 0.6 * s1 + 0.4 * s2);
                const col = c.gain * pulse * along * (0.25 + 1.1 * r ** 2.2);
                const L = h * c.len * (0.7 + 0.6 * r);
                const e2 = edge + h * 0.03 * (r - 0.5); // bright rays reach a little lower: ragged bottom edge
                for (let y = 0; y < h; y++) {
                    const up = e2 - y;
                    if (up < -22 * s || up > L * 3.5) continue;
                    const I = col * smooth(-22 * s, 8 * s, up) * Math.exp(-Math.max(0, up) / L);
                    const hi = smooth(0.3 * L, 1.8 * L, up); // 0 low (green) .. 1 high (purple)
                    // the curtain leans a little: spread over the two nearest columns (no gaps, no stripes)
                    const xf = x + up * c.slant * 0.3;
                    const x0 = Math.floor(xf);
                    const fr = xf - x0;
                    for (const [xs, wgt] of [[x0, 1 - fr], [x0 + 1, fr]]) {
                        if (xs < 0 || xs >= w) continue;
                        const k = (y * w + xs) * 3;
                        const v = I * wgt;
                        aur[k] += v * (0.15 + 0.45 * hi);
                        aur[k + 1] += v * (0.95 - 0.75 * hi);
                        aur[k + 2] += v * (0.45 + 0.25 * hi);
                    }
                }
            }
        }
    };
    return async (f, frames) => {
        drawAurora(f / frames);
        for (let i = 0; i < w * h * 3; i++) half[i] = Math.min(255, Math.round(aur[i] * 255));
        const big = await sharp(half, { raw: { width: w, height: h, channels: 3 } }).resize(dW, dH, { kernel: "cubic" }).blur(Math.max(0.3, 1.5 * s)).raw().toBuffer();
        for (let p = 0; p < dW * dH; p++) {
            const tr = tree[p];
            for (let c = 0; c < 3; c++) {
                const sk = sky[p * 3 + c];
                const a = big[p * 3 + c] / 255;
                const lit = 1 - (1 - sk) * (1 - a); // screen: light adds to the sky
                const treeCol = 0.01 + 0.06 * a; // trees: near black, faintly lit by the aurora from above
                out[p * 3 + c] = Math.round(255 * (lit * (1 - tr) + treeCol * tr));
            }
        }
        return out;
    };
};

// ---------- Fireflies ----------
/** Twilight sky to a dark green meadow, a faint mist above the grass, the grass as a silhouette. */
const drawMeadow = (dW: number, dH: number, s: number, fbm: (x: number, y: number, o: number) => number, rnd: () => number): Buffer => {
    const grass = new Float32Array(dW * dH);
    const back = new Float32Array(dW * dH);
    const blade = (buf: Float32Array, base: number, hMin: number, hMax: number): void => {
        const x0 = rnd() * dW;
        const len = (hMin + (hMax - hMin) * rnd() ** 1.8) * s;
        const lean = (rnd() - 0.5) * len * 0.9;
        const wd = (1.2 + 2.2 * rnd()) * s;
        for (let y = 0; y < len; y++) {
            const t = y / len;
            const cx = x0 + lean * t * t;
            const half = (wd / 2) * (1 - t * 0.9);
            for (let x = Math.floor(cx - half - 1); x <= Math.ceil(cx + half + 1); x++) {
                if (x < 0 || x >= dW) continue;
                const cov = Math.max(0, Math.min(1, half + 0.5 - Math.abs(x - cx)));
                const yy = Math.round(base - y);
                if (yy >= 0 && yy < dH) buf[yy * dW + x] = Math.max(buf[yy * dW + x], cov);
            }
        }
    };
    const count = Math.round(2600 * s);
    for (let i = 0; i < count; i++) blade(back, dH - 30 * s, 40, 150);
    for (let i = 0; i < count; i++) blade(grass, dH + 5 * s, 30, 190);
    const out = Buffer.alloc(dW * dH * 3);
    for (let y = 0; y < dH; y++) {
        const t = y / dH;
        const sky = [8 + 10 * t, 14 + 26 * t, 34 + 8 * t];
        for (let x = 0; x < dW; x++) {
            const mist = 0.22 * Math.exp(-(((y - dH * 0.8) / (dH * 0.08)) ** 2)) * (0.6 + 0.8 * fbm((x / s) / 400, (y / s) / 120, 3));
            let c = [sky[0] + 60 * mist, sky[1] + 80 * mist, sky[2] + 70 * mist];
            const gb = y >= dH - 30 * s ? 1 : back[y * dW + x];
            const gf = grass[y * dW + x];
            c = c.map((v, i) => v + ([10, 22, 16][i] - v) * gb);
            c = c.map((v, i) => v + ([3, 8, 5][i] - v) * gf);
            const n = (rnd() - 0.5) * 2;
            const k = (y * dW + x) * 3;
            out[k] = clamp255(c[0] + n);
            out[k + 1] = clamp255(c[1] + n);
            out[k + 2] = clamp255(c[2] + n);
        }
    }
    return out;
};

/**
 * Evening meadow with fireflies. Each firefly hovers around a home point on a closed path (whole sine cycles per loop) and blinks: dark most of
 * the time, a slow glow once or twice per loop.
 */
const firefliesDraw = (dW: number, dH: number, s: number): ((f: number, frames: number) => Buffer) => {
    const rnd = seeded(777);
    const meadow = drawMeadow(dW, dH, s, makeNoise(seeded(778)), rnd);
    const flies = Array.from({ length: 55 }, () => {
        const near = rnd() < 0.25;
        return {
            x: rnd() * dW, y: dH * (0.25 + 0.7 * rnd()),
            ax: (30 + 90 * rnd()) * s, ay: (15 + 50 * rnd()) * s, mx: 1 + Math.floor(rnd() * 2), my: 1 + Math.floor(rnd() * 3), px: rnd() * TAU, py: rnd() * TAU,
            blinks: 1 + Math.floor(rnd() * 2), phase: rnd(), on: 0.12 + 0.1 * rnd(),
            core: (near ? 4 : 2.2) * s, halo: (near ? 40 : 20) * s, peak: near ? 1 : 0.8,
        };
    });
    const a = new Float32Array(dW * dH);
    const col = new Float32Array(dW * dH);
    const out = Buffer.alloc(dW * dH * 3);
    return (f, frames) => {
        a.fill(0);
        col.fill(0);
        const t = f / frames;
        for (const fl of flies) {
            let b = 0;
            for (let k = 0; k < fl.blinks; k++) {
                let d = Math.abs(t - ((fl.phase + k / fl.blinks) % 1));
                d = Math.min(d, 1 - d);
                b = Math.max(b, 1 - smooth(0, fl.on, d));
            }
            if (b < 0.01) continue;
            const cx = fl.x + fl.ax * Math.sin(TAU * fl.mx * t + fl.px);
            const cy = fl.y + fl.ay * Math.sin(TAU * fl.my * t + fl.py);
            const R = Math.ceil(fl.halo * 2.2);
            for (let dy = -R; dy <= R; dy++)
                for (let dx = -R; dx <= R; dx++) {
                    const x = Math.round(cx) + dx;
                    const y = Math.round(cy) + dy;
                    if (x < 0 || y < 0 || x >= dW || y >= dH) continue;
                    const r2 = dx * dx + dy * dy;
                    const core = Math.exp(-r2 / (fl.core * fl.core));
                    const halo = 0.6 * Math.exp(-r2 / (fl.halo * fl.halo));
                    const v = fl.peak * b * Math.min(1, core + halo);
                    if (v < 0.003) continue;
                    const k = y * dW + x;
                    a[k] = 1 - (1 - a[k]) * (1 - v);
                    col[k] = Math.max(col[k], core / (core + halo)); // 1 = hot core (pale), 0 = halo (yellow-green)
                }
        }
        meadow.copy(out);
        for (let k = 0; k < dW * dH; k++) {
            if (a[k] === 0) continue;
            const c = col[k];
            const al = a[k];
            const r = 190 + 60 * c;
            const g = 235 + 20 * c;
            const bl = 90 + 140 * c;
            out[k * 3] = clamp255(out[k * 3] + (r - out[k * 3]) * al);
            out[k * 3 + 1] = clamp255(out[k * 3 + 1] + (g - out[k * 3 + 1]) * al);
            out[k * 3 + 2] = clamp255(out[k * 3 + 2] + (bl - out[k * 3 + 2]) * al);
        }
        return out;
    };
};

// ---------- Bokeh ----------
/** Warm out-of-focus lights drifting, drawn at half size (ffmpeg blurs a little and scales up). */
const bokehDraw = (dW: number, dH: number, k: number): ((f: number, frames: number) => Buffer) => {
    const w = Math.round(dW / 2);
    const h = Math.round(dH / 2);
    const rnd = seeded(9001);
    const COLS = [[255, 190, 90], [255, 150, 60], [255, 228, 180], [255, 170, 110]];
    const lights = Array.from({ length: 55 }, () => ({
        x: rnd() * w, y0: rnd(), r: (12 + 42 * rnd() ** 1.5) * k, c: COLS[Math.floor(rnd() * COLS.length)], a: 0.18 + 0.32 * rnd(),
        rise: rnd() < 0.7 ? 1 : 0, swA: (10 + 25 * rnd()) * k, swM: 1 + Math.floor(rnd() * 2), swP: rnd() * TAU, brM: 1 + Math.floor(rnd() * 3), brP: rnd() * TAU,
    }));
    const acc = new Float32Array(w * h * 3);
    const out = Buffer.alloc(w * h * 3);
    return (f, frames) => {
        const t = f / frames;
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
                const vig = 1 - 0.55 * Math.min(1, ((x / w - 0.5) ** 2 + (y / h - 0.5) ** 2) * 2.2);
                const i = (y * w + x) * 3;
                acc[i] = 0.15 * vig;
                acc[i + 1] = 0.07 * vig;
                acc[i + 2] = 0.055 * vig;
            }
        for (const l of lights) {
            const span = h + 2 * l.r;
            const cy = l.rise ? (1 - ((l.y0 + t) % 1)) * span - l.r : l.y0 * h; // rising ones drift up one screen per loop
            const cx = l.x + l.swA * Math.sin(TAU * l.swM * t + l.swP);
            const br = l.a * (0.7 + 0.3 * Math.sin(TAU * l.brM * t + l.brP));
            const R = Math.ceil(l.r + 2);
            for (let dy = -R; dy <= R; dy++)
                for (let dx = -R; dx <= R; dx++) {
                    const x = Math.round(cx) + dx;
                    const y = Math.round(cy) + dy;
                    if (x < 0 || y < 0 || x >= w || y >= h) continue;
                    const d = Math.hypot(dx, dy) / l.r;
                    if (d > 1.05) continue;
                    const disc = 1 - smooth(0.9, 1.04, d);
                    const rim = 0.35 * Math.exp(-(((d - 0.93) / 0.06) ** 2));
                    const v = br * (disc * 0.75 + rim);
                    const i = (y * w + x) * 3;
                    for (let c = 0; c < 3; c++) acc[i + c] = 1 - (1 - acc[i + c]) * (1 - v * (l.c[c] / 255)); // screen
                }
        }
        for (let i = 0; i < w * h * 3; i++) out[i] = clamp255(acc[i] * 255);
        return out;
    };
};

// ---------- Dappled sunlight ----------
/**
 * The light map: sun everywhere, minus soft shadows of leaves on swaying branches (as if a tree stood outside a sunny window). Drawn at half size;
 * ffmpeg blurs it and scales it up; the render multiplies it over the wall and the frame.
 */
const dappleDraw = (dW: number, dH: number): ((f: number, frames: number) => Buffer) => {
    const w = Math.round(dW / 2);
    const h = Math.round(dH / 2);
    const k = w / 960; // the numbers below are for 960 x 540
    const rnd = seeded(9001); // the spike's leaf layout: it crosses the frame (other seeds leave it in the corners)
    const branches = [
        { bx: -40, by: 60, dir: 0.35, len: 700, swayA: 0.035, swayM: 1, swayP: 0 },
        { bx: 1000, by: -30, dir: 2.3, len: 620, swayA: 0.045, swayM: 1, swayP: 1.7 },
        { bx: 300, by: -60, dir: 1.2, len: 420, swayA: 0.05, swayM: 2, swayP: 3.1 },
        { bx: 1010, by: 380, dir: 3.4, len: 500, swayA: 0.03, swayM: 1, swayP: 4.4 },
    ].map((b) => {
        // leaves along the branch and its twigs: position along (0..1), sideways offset, own flutter
        const leaves = Array.from({ length: 150 }, () => {
            const sPos = 0.15 + 0.85 * rnd();
            const side = (rnd() - 0.5) * 160 * (0.3 + sPos);
            return { s: sPos, side, rx: 10 + 9 * rnd(), ry: 5 + 4 * rnd(), rot: rnd() * TAU, fm: 2 + Math.floor(rnd() * 4), fp: rnd() * TAU, fa: 1.5 + 2.5 * rnd() };
        });
        return { ...b, leaves };
    });
    const D = new Float32Array(w * h);
    const out = Buffer.alloc(w * h * 3);
    return (f, frames) => {
        const t = f / frames;
        D.fill(0);
        for (const b of branches) {
            const ang = b.dir + b.swayA * Math.sin(TAU * b.swayM * t + b.swayP) + 0.015 * Math.sin(TAU * 3 * t + b.swayP);
            const ux = Math.cos(ang);
            const uy = Math.sin(ang);
            const nx = -uy;
            const ny = ux;
            for (let sp = 0; sp < 1; sp += 0.002 / k) {
                const x = Math.round((b.bx + ux * b.len * sp) * k);
                const y = Math.round((b.by + uy * b.len * sp) * k);
                for (let d = -3; d <= 3; d++) {
                    const xx = x + Math.round(nx * d * k);
                    const yy = y + Math.round(ny * d * k);
                    if (xx >= 0 && yy >= 0 && xx < w && yy < h) D[yy * w + xx] += 0.5 * (1 - sp);
                }
            }
            for (const lf of b.leaves) {
                const fl = lf.fa * Math.sin(TAU * lf.fm * t + lf.fp); // flutter
                const cx = (b.bx + ux * b.len * lf.s + nx * (lf.side + fl)) * k;
                const cy = (b.by + uy * b.len * lf.s + ny * (lf.side + fl)) * k;
                const cr = Math.cos(lf.rot + fl * 0.05);
                const sr = Math.sin(lf.rot + fl * 0.05);
                const rx = lf.rx * k;
                const ry = lf.ry * k;
                const R = Math.ceil(rx * 1.6);
                for (let dy = -R; dy <= R; dy++)
                    for (let dx = -R; dx <= R; dx++) {
                        const x = Math.round(cx) + dx;
                        const y = Math.round(cy) + dy;
                        if (x < 0 || y < 0 || x >= w || y >= h) continue;
                        const u = (dx * cr + dy * sr) / rx;
                        const v = (-dx * sr + dy * cr) / ry;
                        D[y * w + x] += Math.exp(-(u * u + v * v) * 1.5);
                    }
            }
        }
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
                const shade = smooth(0.25, 0.75, D[y * w + x]);
                // sun warm, shade a little blue; a soft vignette so the corners are calmer
                const vig = 1 - (0.18 * (((x / w - 0.5) * 2) ** 2 + ((y / h - 0.45) * 2) ** 2)) / 2;
                const i = (y * w + x) * 3;
                out[i] = clamp255((255 - 80 * shade) * vig);
                out[i + 1] = clamp255((246 - 74 * shade) * vig);
                out[i + 2] = clamp255((222 - 44 * shade) * vig);
            }
        return out;
    };
};

// ---------- Falling leaves and petals ----------
type Sample = { a: number; shade: number; base?: number } | null;
/** A leaf in its own frame: u along it (-1 stalk .. 1 tip), v across. */
const leafSample = (u: number, v: number, vein: number): Sample => {
    if (u < -1.25 || u > 1) return null;
    if (u < -0.95) return Math.abs(v) < 0.035 ? { a: 1, shade: 0.55 } : null; // stalk
    const half = 0.48 * Math.pow(Math.max(0, 1 - ((u + 0.15) / 1.0) ** 2), 0.7) * (1 + 0.06 * Math.abs(Math.sin(u * 16)));
    const e = half - Math.abs(v);
    if (e < -0.02) return null;
    let shade = 0.85 + 0.15 * (1 - Math.abs(v) / (half + 1e-6)); // darker at the edge
    if (Math.abs(v) < 0.018) shade *= vein; // mid rib
    for (const sv of [-0.5, -0.15, 0.2, 0.5]) if (Math.abs(Math.abs(v) * 0.9 - (u - sv)) < 0.02 && Math.abs(v) < half * 0.85) shade *= vein * 1.05; // side veins
    return { a: smooth(-0.02, 0.02, e), shade };
};
/** A round petal, narrow at the base (u = -1), a small notch at the tip (u = 1). */
const petalSample = (u: number, v: number): Sample => {
    if (u < -1 || u > 1) return null;
    const half = 0.62 * Math.sqrt(Math.max(0, 1 - u * u)) * (0.55 + 0.45 * smooth(-1, 0.2, u));
    const notch = u > 0.75 && Math.abs(v) < 0.12 * smooth(0.75, 1, u) * 2;
    const e = half - Math.abs(v);
    if (e < -0.03 || notch) return null;
    return { a: smooth(-0.03, 0.03, e), shade: 0.9 + (0.1 * (u + 1)) / 2, base: 1 - smooth(-1, -0.2, u) };
};

/** Frames for ffmpeg: back layer on top, front layer below it (RGBA, premultiplied alpha), in one picture of dW x 2 dH. */
const fallersDraw = (kind: "leaves" | "petals", dW: number, dH: number, s: number): ((f: number, frames: number) => Buffer) => {
    const isLeaf = kind === "leaves";
    const rnd = seeded(isLeaf ? 31 : 32);
    const LEAF_COLS = [[214, 108, 32], [190, 60, 28], [228, 170, 50], [150, 72, 30], [205, 135, 40], [170, 40, 30]];
    const items = Array.from({ length: isLeaf ? 40 : 70 }, () => {
        const near = rnd() < (isLeaf ? 0.22 : 0.2);
        const size = (isLeaf ? (near ? 80 + 40 * rnd() : 38 + 24 * rnd()) : near ? 42 + 18 * rnd() : 20 + 12 * rnd()) * s;
        const colour = isLeaf ? LEAF_COLS[Math.floor(rnd() * LEAF_COLS.length)] : [250, 165 + 35 * rnd(), 190 + 25 * rnd()];
        return {
            near, size, colour,
            x0: rnd() * dW, y0: rnd(), falls: near ? 2 : 1, // whole falls per loop: near ones fall faster
            swayA: ((isLeaf ? 40 : 60) + 80 * rnd()) * s, swayM: 1 + Math.floor(rnd() * 2) + (near ? 1 : 0), swayP: rnd() * TAU,
            spin: (rnd() < 0.5 ? -1 : 1) * (1 + Math.floor(rnd() * 2)), ang0: rnd() * TAU,
            tumbleM: 2 + Math.floor(rnd() * 3), tumbleP: rnd() * TAU,
            dim: isLeaf ? (near ? 1 : 0.8) : 1, vein: 0.8 + 0.1 * rnd(),
        };
    });
    const buf = new Float32Array(dW * dH * 4); // premultiplied rgba
    const out = Buffer.alloc(dW * dH * 2 * 4);
    return (f, frames) => {
        const t = f / frames;
        out.fill(0);
        for (const layer of ["back", "front"] as const) {
            buf.fill(0);
            for (const it of items) {
                if ((layer === "front") !== it.near) continue;
                const R = it.size * 0.75;
                const span = dH + 2 * R;
                const cy = ((it.y0 + it.falls * t) % 1) * span - R;
                const cx = it.x0 + it.swayA * Math.sin(TAU * it.swayM * t + it.swayP);
                const ang = it.ang0 + TAU * it.spin * t + 0.5 * Math.sin(TAU * it.swayM * t + it.swayP);
                const tumble = Math.cos(TAU * it.tumbleM * t + it.tumbleP); // -1..1: which side faces us, and how edge-on
                const sq = Math.max(0.25, Math.abs(tumble));
                const side = tumble >= 0 ? 1 : isLeaf ? 0.72 : 0.88;
                const ca = Math.cos(ang);
                const sa = Math.sin(ang);
                const half = it.size / 2;
                for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) {
                    if (y < 0 || y >= dH) continue;
                    for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
                        if (x < 0 || x >= dW) continue;
                        const dx = x - cx;
                        const dy = y - cy;
                        const u = (dx * ca + dy * sa) / half;
                        const v = (-dx * sa + dy * ca) / half / sq;
                        const sm = isLeaf ? leafSample(u, v, it.vein) : petalSample(u, v);
                        if (!sm) continue;
                        const light = sm.shade * side * it.dim * (0.85 + 0.15 * sq);
                        let c = it.colour;
                        if (!isLeaf) c = c.map((ch, i) => ch + ([255, 250, 240][i] - ch) * (1 - (sm.base ?? 0)) * 0.6); // paler at the base
                        const a = sm.a * (it.near ? 1 : 0.9);
                        const k = (y * dW + x) * 4;
                        const keep = 1 - a;
                        buf[k] = buf[k] * keep + (c[0] / 255) * light * a;
                        buf[k + 1] = buf[k + 1] * keep + (c[1] / 255) * light * a;
                        buf[k + 2] = buf[k + 2] * keep + (c[2] / 255) * light * a;
                        buf[k + 3] = buf[k + 3] * keep + a;
                    }
                }
            }
            // Kept premultiplied: ffmpeg scales the layers up (4K), and straight colour with black under the clear pixels would give a dark edge.
            const base = layer === "back" ? 0 : dW * dH * 4;
            for (let p = 0; p < dW * dH * 4; p += 4) {
                if (buf[p + 3] <= 0) continue; // clear (most of the picture): already 0
                for (let c = 0; c < 4; c++) out[base + p + c] = clamp255(buf[p + c] * 255);
            }
        }
        return out;
    };
};

/** Blurred autumn wood (warm amber light, orange / yellow / red foliage) or blurred spring (pale sky, blossom in the top corners, fresh green low down). */
const fallersBackground = (kind: "leaves" | "petals", W: number, H: number): Promise<Buffer> => {
    const rnd = seeded(kind === "leaves" ? 41 : 42);
    if (kind === "leaves") {
        const blobs = Array.from({ length: 40 }, () => ({ x: rnd(), y: rnd() * 0.9, r: 0.06 + 0.12 * rnd(), a: 0.3 + 0.3 * rnd(), c: [[230, 140, 50], [240, 190, 80], [170, 60, 30], [120, 70, 30], [90, 80, 40]][Math.floor(rnd() * 5)] }));
        return blobBackground(W, H, rnd, (t) => [150 - 70 * t, 95 - 50 * t, 55 - 30 * t], blobs, 16);
    }
    const blobs: { x: number; y: number; r: number; a: number; c: number[] }[] = [];
    for (let i = 0; i < 40; i++) {
        const left = rnd() < 0.5;
        blobs.push({ x: left ? rnd() * 0.3 : 0.7 + rnd() * 0.3, y: rnd() * 0.35, r: 0.04 + 0.07 * rnd(), a: 0.6 + 0.3 * rnd(), c: rnd() < 0.6 ? [245, 190, 210] : [252, 240, 245] });
    }
    for (let i = 0; i < 25; i++) blobs.push({ x: rnd(), y: 0.8 + 0.2 * rnd(), r: 0.06 + 0.08 * rnd(), a: 0.5, c: rnd() < 0.5 ? [150, 190, 110] : [110, 160, 90] });
    return blobBackground(W, H, rnd, (t) => [185 + 45 * t, 210 + 25 * t, 235 + 5 * t], blobs, 8);
};

// ---------- Files ----------
/**
 * The files of a loop backdrop for a video of W x H, drawn the first time (it takes from seconds to minutes: aurora is the slowest) and then reused.
 * Dapple's light is white in the frame's window, so it is kept per frame shape / material / mat.
 */
export const ensureLoopBackdropFiles = async (backdrop: FlashbackBackdrop & { id: LoopBackdropId }, border: BorderSpec, W: number, H: number, onChild?: OnChild): Promise<LoopBackdropFiles> => {
    const { id } = backdrop;
    const loopSec = LOOP_SEC[id];
    const frames = loopSec * FPS;
    const { dW, dH, s } = drawSize(W, H);
    const draw = <T>(fn: (f: number, frames: number) => T) => (f: number) => fn(f, frames);
    if (id === "dapple") {
        const wall = (await ensureBackdropFiles({ id: "wall-plaster", front: false }, border, W, H)).background;
        const file = loopFile(`dapple-light-${flashbackBorderKey(border)}`, W, H);
        if (await fileExists(file)) return { loopSec, light: { file, wall } };
        const { frame, mask } = await ensureBorderClearFiles(border, W, H);
        const fn = dappleDraw(dW, dH);
        await encodeAtomic([file], ([out]) =>
            encodeLoop(
                {
                    frames, width: Math.round(dW / 2), height: Math.round(dH / 2), pixFmt: "rgb24",
                    // The light map is soft (a tree far from the wall): blur, scale up. The window (inside the mask, where the frame is see-through)
                    // is screened white: the photo keeps full light.
                    filter:
                        stillIn(mask, "format=gray", "m") +
                        stillIn(frame, "format=rgba,alphaextract,negate", "ia") +
                        `[0:v]gblur=sigma=${(6 * s).toFixed(2)},${SCALE(W, H)},format=gbrp[l];` +
                        `[m][ia]blend=all_mode=multiply:shortest=1,format=gbrp[win];[l][win]blend=all_mode=screen:shortest=1,format=yuv420p[o]`,
                    outputs: [{ label: "o", file: out, pixFmt: "yuv420p" }],
                },
                draw(fn),
                onChild,
            ),
        );
        return { loopSec, light: { file, wall } };
    }
    const loop = loopFile(id, W, H);
    const front = id === "leaves" || id === "petals" ? { colour: loopFile(`${id}-front`, W, H), matte: loopFile(`${id}-front-matte`, W, H) } : undefined;
    if ((await fileExists(loop)) && (!front || ((await fileExists(front.colour)) && (await fileExists(front.matte))))) return { loop, loopSec, front };

    if (id === "aurora") {
        const fn = auroraDraw(dW, dH, s);
        await encodeAtomic([loop], ([out]) => encodeLoop({ frames, width: dW, height: dH, pixFmt: "rgb24", filter: `[0:v]${SCALE(W, H)},format=yuv420p[o]`, outputs: [{ label: "o", file: out, pixFmt: "yuv420p" }] }, draw(fn), onChild));
    } else if (id === "fireflies") {
        const fn = firefliesDraw(dW, dH, s);
        await encodeAtomic([loop], ([out]) => encodeLoop({ frames, width: dW, height: dH, pixFmt: "rgb24", filter: `[0:v]${SCALE(W, H)},format=yuv420p[o]`, outputs: [{ label: "o", file: out, pixFmt: "yuv420p" }] }, draw(fn), onChild));
    } else if (id === "bokeh") {
        const fn = bokehDraw(dW, dH, s);
        await encodeAtomic([loop], ([out]) =>
            encodeLoop({ frames, width: Math.round(dW / 2), height: Math.round(dH / 2), pixFmt: "rgb24", filter: `[0:v]gblur=sigma=${Math.max(0.3, 0.8 * s).toFixed(2)},${SCALE(W, H)},format=yuv420p[o]`, outputs: [{ label: "o", file: out, pixFmt: "yuv420p" }] }, draw(fn), onChild),
        );
    } else {
        const kind = id;
        const bg = await ensureFile(fileName(kind === "leaves" ? "autumn-bg" : "spring-bg", W, H), () => fallersBackground(kind, W, H));
        const fn = fallersDraw(kind, dW, dH, s);
        // One run: the back layer is laid over the background (the loop); the front layer goes out as colour + matte.
        await encodeAtomic([loop, front!.colour, front!.matte], ([outLoop, outColour, outMatte]) =>
            encodeLoop(
                {
                    frames, width: dW, height: dH * 2, pixFmt: "rgba",
                    filter:
                        stillIn(bg, "format=rgba", "bg") +
                        `[0:v]split=2[s1][s2];[s1]crop=${dW}:${dH}:0:0,${SCALE(W, H)}[back];[s2]crop=${dW}:${dH}:0:${dH},${SCALE(W, H)},format=rgba,split=2[f1][f2];` +
                        `[bg][back]overlay=alpha=premultiplied:shortest=1,format=yuv420p[loop];[f1]format=yuv444p[colour];[f2]alphaextract,format=yuv420p[matte]`,
                    outputs: [{ label: "loop", file: outLoop, pixFmt: "yuv420p" }, { label: "colour", file: outColour, pixFmt: "yuv444p" }, { label: "matte", file: outMatte, pixFmt: "yuv420p" }],
                },
                draw(fn),
                onChild,
            ),
        );
    }
    return { loop, loopSec, front };
};

// =====================================================================================================================
// For the render
// =====================================================================================================================

/** How fast the layers of snow and rain scroll (part of the height / width per frame; see `RenderBackdrop`), far to near. Rain moves along its slant. */
const SNOW_SCROLL = [
    { v: -0.0012, h: 0.00015 },
    { v: -0.0026, h: 0.0003 },
    { v: -0.005, h: 0.0006 },
];
const RAIN_SCROLL = [
    { v: -0.018, h: 0.002 },
    { v: -0.028, h: 0.00315 },
    { v: -0.04, h: 0.0045 },
];

/**
 * Everything a render with a backdrop needs, drawn the first time: the frame with a see-through outside (`frame`, it replaces the black one) and the
 * backdrop's files. `backdrop` is the one that is used (`flashbackBackdropFor`). A loop can take a minute or more to draw the first time.
 */
export const ensureRenderBackdrop = async (backdrop: FlashbackBackdrop, border: BorderSpec, W: number, H: number, onChild?: OnChild): Promise<{ frame: string; backdrop: RenderBackdrop }> => {
    const { frame, mask } = await ensureBorderClearFiles(border, W, H);
    const { id } = backdrop;
    if (isStillBackdrop(id)) {
        const files = await ensureBackdropFiles({ ...backdrop, id }, border, W, H);
        const speeds = id === "snow" ? SNOW_SCROLL : RAIN_SCROLL;
        // Only snow's near layer can go in front of the frame.
        const layers = files.layers.map((file, i) => ({ file, ...speeds[i], front: id === "snow" && backdrop.front && i === files.layers.length - 1 }));
        return { frame, backdrop: { mask, background: { file: files.background }, layers } };
    }
    const files = await ensureLoopBackdropFiles({ ...backdrop, id }, border, W, H, onChild);
    if (files.light) return { frame, backdrop: { mask, background: { file: files.light.wall }, layers: [], light: { file: files.light.file, loopSec: files.loopSec } } };
    // Leaves and petals: the near layer in front of the frame, or over the loop under the photo.
    const near = files.front ? { ...files.front, loopSec: files.loopSec, front: backdrop.front } : undefined;
    return { frame, backdrop: { mask, background: { file: files.loop!, loopSec: files.loopSec }, layers: [], near } };
};
