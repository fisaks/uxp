import { mkdir } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { FlashbackBackdrop, FlashbackBackdropId, flashbackBorderKey } from "@pic/common";
import { picConfig } from "../pic.config";
import { BorderSpec, ensureBorderClearFiles, writeAtomic, yieldToLoop } from "./flashback-border";
import { fileExists } from "./flashback-files";

/**
 * What fills the area outside the frame of a Flashback ("backdrop"). Everything is drawn by code, once, and kept as files under the render dir.
 * This file has the still ones: the three walls (with the frame's hanging shadow), snow and rain (three layers that ffmpeg scrolls at different
 * speeds, over a still background). Sizes follow the video: a picture 1080 high is the design, other sizes scale from it.
 */

/** Change this when a look changes: drawn images are kept on disk under this name. */
export const BACKDROP_VERSION = 1;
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
