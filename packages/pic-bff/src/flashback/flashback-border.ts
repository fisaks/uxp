import { randomUUID } from "crypto";
import { mkdir, rename, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { FLASHBACK_BORDER_DESIGN, FlashbackBorder, FlashbackBorderLayout, flashbackBorderLayout } from "@pic/common";
import { picConfig } from "../pic.config";
import { fileExists } from "./flashback-files";

/**
 * The border of a Flashback: a picture frame laid over the video, with a window the photos show through.
 * Drawn pixel by pixel (stepped moulding, a texture that follows the shape, shadows, a mat, a faint glare on the glass).
 * All the numbers below are in "design units": a picture 1080 units high. Other sizes scale from that.
 */
export type BorderSpec = FlashbackBorder;

/** The see-through part, in pixels. For two ovals the box spans both windows. */
export type BorderWindow = { x: number; y: number; w: number; h: number; round: boolean };

/** Change this when the look changes: drawn images are kept on disk under this name. */
export const BORDER_VERSION = 1;
const ASSET_DIR = path.join(__dirname, "..", "..", "assets", "borders");
const SUPERSAMPLE = 2;
const DESIGN_H = FLASHBACK_BORDER_DESIGN.height;
const DESIGN_W = FLASHBACK_BORDER_DESIGN.width;
const PROFILE_STEPS = 1024;

const layoutOf = flashbackBorderLayout;
type Layout = FlashbackBorderLayout;

/** A pixel position without float noise (so 220.0000001 does not round up to the next even pixel). */
const px = (n: number): number => Math.round(n * 1e6) / 1e6;
const floorEven = (n: number): number => Math.floor(px(n) / 2) * 2;
const ceilEven = (n: number): number => Math.ceil(px(n) / 2) * 2;

/**
 * The window box in pixels, for an output of W x H (16:9). Sizes are even so video filters accept them. The box is rounded outwards, so it never
 * falls short of the window drawn in the frame (no black line at its edge); the extra pixel or two lies under the frame.
 */
export const borderWindow = (border: BorderSpec, W: number, H: number): BorderWindow => {
    const { hw, hh, ellipse, centres } = layoutOf(border);
    const s = H / DESIGN_H;
    const halfW = (hw + Math.max(...centres.map(Math.abs))) * s;
    const x = floorEven(W / 2 - halfW);
    const y = floorEven(H / 2 - hh * s);
    return { x, y, w: ceilEven(W / 2 + halfW) - x, h: ceilEven(H / 2 + hh * s) - y, round: ellipse };
};

/**
 * The ovals' windows of the frame in pixels, relative to the window box: one per item shown at the same time (a single frame has one, the whole box).
 * Rounded outwards like the box, all the same size (every item is made at that size), and never outside the box.
 */
export const borderPanes = (border: BorderSpec, W: number, H: number): { x: number; y: number; w: number; h: number }[] => {
    const { hw, hh, centres } = layoutOf(border);
    const s = H / DESIGN_H;
    const box = borderWindow(border, W, H);
    const exact = centres.map((c) => ({ left: W / 2 + (c - hw) * s - box.x, right: W / 2 + (c + hw) * s - box.x }));
    const w = Math.min(box.w, Math.max(...exact.map((e) => ceilEven(e.right) - floorEven(e.left))));
    const y = floorEven(H / 2 - hh * s) - box.y;
    const h = ceilEven(H / 2 + hh * s) - box.y - y;
    return exact.map((e) => ({ x: Math.max(0, Math.min(floorEven(e.left), box.w - w)), y, w, h }));
};

// ---------- Materials ----------
type Texture = { data: Buffer; w: number; h: number };
type MaterialMaps = { diff: Texture; nor: Texture; rough: Texture; texPerUnit: number; metal: boolean };

const loadTexture = async (file: string): Promise<Texture> => {
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
};

const materialCache = new Map<BorderSpec["material"], Promise<MaterialMaps>>();
const materialMaps = (material: BorderSpec["material"]): Promise<MaterialMaps> => {
    let maps = materialCache.get(material);
    if (!maps) {
        const dir = path.join(ASSET_DIR, material);
        maps = Promise.all(["diff", "normal", "rough"].map((name) => loadTexture(path.join(dir, `${name}.jpg`)))).then(([diff, nor, rough]) => ({
            diff,
            nor,
            rough,
            // texture pixels per design unit: tuned on 2048 px textures, so scale by the size we have
            texPerUnit: (material === "wood" ? 1.4 : 2.0) * (diff.w / 2048),
            metal: material === "gold",
        }));
        materialCache.set(material, maps);
    }
    return maps;
};

const sample = (t: Texture, u: number, v: number, out: number[]): void => {
    u = ((u % t.w) + t.w) % t.w;
    v = ((v % t.h) + t.h) % t.h;
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const fx = u - x0;
    const fy = v - y0;
    const x1 = (x0 + 1) % t.w;
    const y1 = (y0 + 1) % t.h;
    for (let c = 0; c < 3; c++) {
        const a = t.data[(y0 * t.w + x0) * 3 + c];
        const b = t.data[(y0 * t.w + x1) * 3 + c];
        const d = t.data[(y1 * t.w + x0) * 3 + c];
        const e = t.data[(y1 * t.w + x1) * 3 + c];
        out[c] = ((a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy) / 255;
    }
};

// ---------- Shapes: distance d from the window edge (negative inside), outward normal, coordinate along the edge ----------
type Geo = { d: number; nx: number; ny: number; /** along the edge (straight sides) */ s: number; /** angle (ellipse) */ t: number; side: number };

const rectangleAt = (hw: number, hh: number, x: number, y: number, o: Geo): void => {
    const dx = x - DESIGN_W / 2;
    const dy = y - DESIGN_H / 2;
    const ex = Math.abs(dx) - hw;
    const ey = Math.abs(dy) - hh;
    if (ex > ey) {
        o.d = ex;
        o.nx = Math.sign(dx) || 1;
        o.ny = 0;
        o.s = dy;
        o.side = dx > 0 ? 1 : 3;
    } else {
        o.d = ey;
        o.nx = 0;
        o.ny = Math.sign(dy) || 1;
        o.s = dx;
        o.side = dy > 0 ? 2 : 0;
    }
};

/** Distance to an ellipse: a few Newton steps on the offset curve. */
const ellipseAt = (cx: number, a: number, b: number, x: number, y: number, o: Geo): void => {
    const px = x - cx;
    const py = y - DESIGN_H / 2;
    let d = (Math.sqrt((px * px) / (a * a) + (py * py) / (b * b)) - 1) * Math.min(a, b);
    const lo = -Math.min(a, b) + 1;
    for (let i = 0; i < 8; i++) {
        const A = a + d;
        const B = b + d;
        const G = (px * px) / (A * A) + (py * py) / (B * B) - 1;
        const dG = (-2 * px * px) / (A * A * A) - (2 * py * py) / (B * B * B);
        if (dG === 0) break;
        d = Math.max(lo, d - G / dG);
    }
    const A = a + d;
    const B = b + d;
    const nx = px / (A * A);
    const ny = py / (B * B);
    const n = Math.hypot(nx, ny) || 1;
    o.d = d;
    o.nx = nx / n;
    o.ny = ny / n;
    o.t = Math.atan2(py / B, px / A);
    o.side = 0;
};

const makeShape = (lay: Layout): ((x: number, y: number, o: Geo) => void) => {
    if (!lay.ellipse) return (x, y, o) => rectangleAt(lay.hw, lay.hh, x, y, o);
    const tmp: Geo = { d: 0, nx: 0, ny: 0, s: 0, t: 0, side: 0 };
    return (x, y, o) => {
        o.d = Infinity;
        for (const c of lay.centres) {
            ellipseAt(DESIGN_W / 2 + c, lay.hw, lay.hh, x, y, tmp);
            if (tmp.d < o.d) Object.assign(o, tmp);
        }
    };
};

const ramanujan = (a: number, b: number): number => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));

// ---------- The moulding profile across the frame, x 0 (inner edge) .. 1 (outer edge), height as a fraction of the frame width ----------
const profile = (x: number): number => {
    if (x < 0.14) return 0.1 + 0.07 * Math.sin((Math.PI * x) / 0.14); // inner bead
    if (x < 0.2) return 0.1; // fillet
    if (x < 0.6) return 0.1 + 0.25 * (1 - Math.cos((Math.PI / 2) * ((x - 0.2) / 0.4))); // cove
    if (x < 0.88) return 0.35 + 0.05 * Math.sin(Math.PI * ((x - 0.6) / 0.28)); // top
    return 0.35 * Math.cos((Math.PI / 2) * ((x - 0.88) / 0.12)); // rounded outer edge
};
const prof = new Float64Array(PROFILE_STEPS + 1);
const slope = new Float64Array(PROFILE_STEPS + 1);
const occlusion = new Float64Array(PROFILE_STEPS + 1);
for (let i = 0; i <= PROFILE_STEPS; i++) prof[i] = profile(i / PROFILE_STEPS);
for (let i = 0; i <= PROFILE_STEPS; i++) {
    const lo = Math.max(0, i - 1);
    const hi = Math.min(PROFILE_STEPS, i + 1);
    slope[i] = (prof[hi] - prof[lo]) / ((hi - lo) / PROFILE_STEPS);
}
for (let i = 0; i <= PROFILE_STEPS; i++) {
    let m = 0;
    for (let k = Math.max(0, i - 120); k <= Math.min(PROFILE_STEPS, i + 120); k++) m = Math.max(m, prof[k]);
    occlusion[i] = 1 - 0.55 * Math.min(1, Math.max(0, (m - prof[i]) / 0.25));
}

// ---------- Light ----------
const LIGHT = ((): number[] => {
    const v = [-0.5, -0.6, 0.62];
    const n = Math.hypot(...v);
    return v.map((c) => c / n);
})();
const LIGHT_XY = ((): number[] => {
    const n = Math.hypot(LIGHT[0], LIGHT[1]);
    return [LIGHT[0] / n, LIGHT[1] / n];
})();
const smooth = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
const noise = (x: number, y: number): number => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
};
/** Lets other work (the server's requests) in between rows. */
export const yieldToLoop = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

/** What lies outside the frame: black (the video), or see-through with the frame's soft cast shadow (a backdrop is drawn there). */
export type BorderOutside = "black" | "clear";

type BorderPixels = { rgba: Buffer; /** 255 where the frame's middle line is or inside it: the part the photo clips are cut to (clear only) */ mask: Buffer | null };

const renderBorder = async (border: BorderSpec, W: number, H: number, outside: BorderOutside): Promise<BorderPixels> => {
    const lay = layoutOf(border);
    const maps = await materialMaps(border.material);
    const { diff, nor, rough, texPerUnit, metal } = maps;
    const { mat: M, band: F } = lay;
    const withMat = M > 0;
    const shape = makeShape(lay);
    const scale = H / DESIGN_H;
    // The design is 16:9; for another width the border is centred in it.
    const offsetX = (W / scale - DESIGN_W) / 2;
    // A whole number of texture tiles around an ellipse, so the grain has no seam.
    const tiles = lay.ellipse ? Math.max(1, Math.round((ramanujan(lay.hw + M + F / 2, lay.hh + M + F / 2) * texPerUnit) / diff.w)) : 0;
    const sideOffset = [0, 517, 1033, 1511];
    const out = Buffer.alloc(W * H * 4);
    const mask = outside === "clear" ? Buffer.alloc(W * H) : null;
    const g: Geo = { d: 0, nx: 0, ny: 0, s: 0, t: 0, side: 0 };
    const c = [0, 0, 0];
    const nn = [0, 0, 0];
    const rr = [0, 0, 0];
    const samples = SUPERSAMPLE * SUPERSAMPLE;

    for (let y = 0; y < H; y++) {
        if (y % 16 === 15) await yieldToLoop();
        for (let x = 0; x < W; x++) {
            let R = 0;
            let G = 0;
            let B = 0;
            let A = 0;
            let inside = 0;
            for (let sy = 0; sy < SUPERSAMPLE; sy++)
                for (let sx = 0; sx < SUPERSAMPLE; sx++) {
                    const px = (x + (sx + 0.5) / SUPERSAMPLE) / scale - offsetX;
                    const py = (y + (sy + 0.5) / SUPERSAMPLE) / scale;
                    shape(px, py, g);
                    const d = g.d;
                    let r = 0;
                    let gg = 0;
                    let b = 0;
                    let a = 1;
                    if (d < M + F / 2) inside++;
                    if (d > M + F) {
                        if (outside === "clear") {
                            // see-through, with the frame's soft shadow falling away from the light (down-right)
                            const away = -(g.nx * LIGHT_XY[0] + g.ny * LIGHT_XY[1]);
                            const len = 14 + 34 * Math.max(0, away);
                            a = 0.6 * (1 - smooth(0, len, d - M - F));
                        }
                    } else if (d >= M) {
                        // ---- the frame ----
                        const xf = (d - M) / F;
                        const i = Math.min(PROFILE_STEPS, Math.max(0, Math.round(xf * PROFILE_STEPS)));
                        const u = lay.ellipse ? (g.t / (2 * Math.PI)) * tiles * diff.w : g.s * texPerUnit + sideOffset[g.side];
                        const v = (d - M) * texPerUnit + (lay.ellipse ? 0 : sideOffset[g.side] * 0.37);
                        sample(diff, u, v, c);
                        sample(nor, u, v, nn);
                        sample(rough, u, v, rr);
                        const tx = -g.ny;
                        const ty = g.nx; // along the edge
                        const k = metal ? 0.35 : 0.5;
                        const tnx = (nn[0] * 2 - 1) * k;
                        const tny = (nn[1] * 2 - 1) * k;
                        let Nx = -slope[i] * g.nx + tnx * tx + tny * g.nx;
                        let Ny = -slope[i] * g.ny + tnx * ty + tny * g.ny;
                        let Nz = 1;
                        const nl = Math.hypot(Nx, Ny, Nz);
                        Nx /= nl;
                        Ny /= nl;
                        Nz /= nl;
                        const ndl = Math.max(0, Nx * LIGHT[0] + Ny * LIGHT[1] + Nz * LIGHT[2]);
                        const hz = LIGHT[2] + 1;
                        const hl = Math.hypot(LIGHT[0], LIGHT[1], hz);
                        const ndh = Math.max(0, (Nx * LIGHT[0] + Ny * LIGHT[1] + Nz * hz) / hl);
                        const rough1 = rr[0];
                        const occ = occlusion[i];
                        if (metal) {
                            // Metal: the colour is the reflection of a soft studio light, tinted by the metal.
                            const Rx = 2 * Nz * Nx;
                            const Ry = 2 * Nz * Ny;
                            const Rz = 2 * Nz * Nz - 1;
                            const toLight = Rx * LIGHT[0] + Ry * LIGHT[1] + Rz * LIGHT[2];
                            const env = 0.12 + 0.75 * smooth(-0.1, 0.9, toLight) + 0.25 * smooth(0.2, 1, -Ry);
                            const spec = Math.pow(ndh, 8 + 120 * (1 - rough1)) * 1.4;
                            r = c[0] * 1.0 * (env + spec) * occ + spec * 0.25;
                            gg = c[1] * 0.8 * (env + spec) * occ + spec * 0.22;
                            b = c[2] * 0.45 * (env + spec) * occ + spec * 0.15;
                        } else {
                            const spec = Math.pow(ndh, 40) * 0.35 * (1 - rough1 * 0.6);
                            const lit = (0.3 + 0.95 * ndl) * occ;
                            r = c[0] * lit + spec;
                            gg = c[1] * lit + spec;
                            b = c[2] * lit + spec;
                        }
                        // The outer edge falls into the dark.
                        const edge = smooth(1, 0.96, xf);
                        r *= edge;
                        gg *= edge;
                        b *= edge;
                    } else if (d >= 0) {
                        // ---- the mat ----
                        const q = M - d; // distance from the frame's inner edge
                        const toward = g.nx * LIGHT_XY[0] + g.ny * LIGHT_XY[1];
                        const n = 0.97 + 0.03 * noise(Math.floor(px), Math.floor(py)) - 0.015 * Math.sin(px * 0.013 + py * 0.007);
                        let base = [0.93 * n, 0.9 * n, 0.83 * n];
                        let lit = 0.92;
                        if (d < 7) {
                            // the cut edge, at an angle down to the photo: white core, lit by its slope
                            lit = 0.72 + 0.35 * Math.max(0, (-g.nx * LIGHT[0] - g.ny * LIGHT[1] + LIGHT[2]) / Math.SQRT2);
                            base = [0.98, 0.97, 0.94];
                        }
                        // shadow of the frame on the mat
                        const len = F * 0.1 * 1.3 * Math.max(0, toward) + 2;
                        const sh = 1 - 0.5 * (1 - smooth(0, len, q)) - 0.15 * Math.exp(-q / 3);
                        r = base[0] * lit * sh;
                        gg = base[1] * lit * sh;
                        b = base[2] * lit * sh;
                    } else {
                        // ---- the window: the photo shows through; shadow from the edge, and a faint glare on the glass ----
                        const q = -d;
                        const toward = g.nx * LIGHT_XY[0] + g.ny * LIGHT_XY[1];
                        const wall = withMat ? 2 : F * 0.1;
                        const len = wall * 1.3 * Math.max(0, toward) + 1.5;
                        const shadow = Math.min(0.85, 0.55 * (1 - smooth(0, len, q)) + (withMat ? 0.15 : 0.35) * Math.exp(-q / (withMat ? 2 : 5)));
                        const glare = 0.06 * Math.exp(-(((px + py * 1.3 - 1150) / 260) ** 2));
                        a = shadow + glare - shadow * glare;
                        const white = a > 0 ? glare / a : 0;
                        r = gg = b = white;
                    }
                    R += r * a;
                    G += gg * a;
                    B += b * a;
                    A += a;
                }
            const o = (y * W + x) * 4;
            const alpha = A / samples;
            out[o] = alpha > 0 ? Math.min(255, Math.round((R / A) * 255)) : 0;
            out[o + 1] = alpha > 0 ? Math.min(255, Math.round((G / A) * 255)) : 0;
            out[o + 2] = alpha > 0 ? Math.min(255, Math.round((B / A) * 255)) : 0;
            out[o + 3] = Math.round(alpha * 255);
            if (mask) mask[y * W + x] = Math.round((inside / samples) * 255);
        }
    }
    return { rgba: out, mask };
};

/** The border as an RGBA PNG of W x H: opaque frame and mat, a see-through window with a soft shadow, black outside. */
export const drawBorder = async (border: BorderSpec, W: number, H: number): Promise<Buffer> => {
    const { rgba } = await renderBorder(border, W, H, "black");
    return sharp(rgba, { raw: { width: W, height: H, channels: 4 } })
        .png()
        .toBuffer();
};

/** The border with a see-through outside (for a backdrop), and the mask the photo clips are cut to (grey PNG). */
export const drawBorderClear = async (border: BorderSpec, W: number, H: number): Promise<{ frame: Buffer; mask: Buffer }> => {
    const { rgba, mask } = await renderBorder(border, W, H, "clear");
    return {
        frame: await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer(),
        mask: await sharp(mask!, { raw: { width: W, height: H, channels: 1 } }).toColourspace("b-w").png().toBuffer(),
    };
};

/** Written under its own temporary name, then renamed: two draws of the same file at once do not clash, and no half-written file has the real name. */
export const writeAtomic = async (file: string, data: Buffer): Promise<void> => {
    const tmp = `${file}.${randomUUID()}.tmp`;
    await writeFile(tmp, data);
    await rename(tmp, file);
};

/** Where a drawn border is kept. */
export const borderFile = (border: BorderSpec, W: number, H: number): string =>
    path.join(picConfig.renderDir, "borders", `v${BORDER_VERSION}-${border.shape}-${border.material}-${border.mat ? "mat" : "nomat"}-${W}x${H}.png`);

/** Where the see-through frame and its window mask are kept (the black one keeps its name, so old renders stay valid). */
export const borderClearFiles = (border: BorderSpec, W: number, H: number): { frame: string; mask: string } => {
    const base = borderFile(border, W, H).replace(/\.png$/, "");
    return { frame: `${base}-clear.png`, mask: `${base}-mask.png` };
};

/** The see-through frame and the mask as files for ffmpeg: drawn the first time, then reused. */
export const ensureBorderClearFiles = async (border: BorderSpec, W: number, H: number): Promise<{ frame: string; mask: string }> => {
    const files = borderClearFiles(border, W, H);
    if ((await fileExists(files.frame)) && (await fileExists(files.mask))) return files;
    await mkdir(path.dirname(files.frame), { recursive: true });
    const { frame, mask } = await drawBorderClear(border, W, H);
    await writeAtomic(files.mask, mask);
    await writeAtomic(files.frame, frame); // the frame last: it is the one that says "both are there"
    return files;
};

/** The border image as a file for ffmpeg: drawn the first time, then reused. */
export const ensureBorderFile = async (border: BorderSpec, W: number, H: number): Promise<string> => {
    const file = borderFile(border, W, H);
    if (await fileExists(file)) return file;
    await mkdir(path.dirname(file), { recursive: true });
    await writeAtomic(file, await drawBorder(border, W, H));
    return file;
};
