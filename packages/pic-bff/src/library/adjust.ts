import { AdjustSettings } from "@pic/common";
import { Pixels } from "./red-eye";

const KEYS = ["brightness", "contrast", "warmth", "sharpness"] as const;

/** The settings with whole numbers in range, the ones that change nothing left out, always in the same key order (a hash of them is part of an image name). Null = no adjustment. */
export function normalizeAdjust(settings: AdjustSettings | null | undefined): AdjustSettings | null {
    const out: AdjustSettings = {};
    for (const key of KEYS) {
        const value = Math.round(settings?.[key] ?? 0);
        const clamped = key === "sharpness" ? Math.min(100, Math.max(0, value)) : Math.min(100, Math.max(-100, value));
        if (clamped) out[key] = clamped;
    }
    return KEYS.some((k) => out[k]) ? out : null;
}

/** The gamma a brightness stands for: below 1 lifts (0.33 at +100), above 1 lowers (1.8 at -100). */
const gammaOf = (brightness: number): number => (brightness >= 0 ? 1 - 0.0067 * brightness : 1 + 0.008 * -brightness);
const brightnessOf = (gamma: number): number => (gamma <= 1 ? (1 - gamma) / 0.0067 : -(gamma - 1) / 0.008);

/** One tone value 0..1 through brightness (a gamma curve that leaves the brightest tones alone when lifting) and contrast (around the middle). */
function tone(x: number, gamma: number, contrast: number): number {
    let y = x ** gamma;
    if (gamma < 1) y = x + (y - x) * (1 - x * x * x); // protect highlights: a white tablecloth stays white
    const k = contrast >= 0 ? 1 + 0.008 * contrast : 1 + 0.005 * contrast;
    return Math.min(1, Math.max(0, 0.5 + (y - 0.5) * k));
}

/** One 256-entry table per colour channel for brightness, contrast and warmth together (one pass over the pixels, and no rounding between the steps). Null when they change nothing. */
export function buildLuts(settings: AdjustSettings): [Uint8Array, Uint8Array, Uint8Array] | null {
    const { brightness = 0, contrast = 0, warmth = 0 } = settings;
    if (!brightness && !contrast && !warmth) return null;
    const gamma = gammaOf(brightness);
    const w = warmth / 100;
    const gains = [1 + 0.25 * w, 1, 1 - 0.25 * w];
    return gains.map((gain) => {
        const lut = new Uint8Array(256);
        for (let v = 0; v < 256; v++) lut[v] = Math.round(Math.min(1, tone(v / 255, gamma, contrast) * gain) * 255);
        return lut;
    }) as [Uint8Array, Uint8Array, Uint8Array];
}

/** Brightness, contrast and warmth in place. */
export function applyAdjust({ data, width, height, channels }: Pixels, settings: AdjustSettings): void {
    const luts = buildLuts(settings);
    if (!luts) return;
    const [lr, lg, lb] = luts;
    const end = width * height * channels;
    for (let i = 0; i < end; i += channels) {
        data[i] = lr[data[i]];
        data[i + 1] = lg[data[i + 1]];
        data[i + 2] = lb[data[i + 2]];
    }
}

/** The sharpen settings for sharpness 1..100 (sharp's `sharpen`): mild, for a slightly soft photo; a blurred one only gets halos. */
export const sharpenOptions = (sharpness: number) => ({ sigma: 0.8, m1: 0.2 + 1.3 * (sharpness / 100), m2: 0.3 + 1.7 * (sharpness / 100) });

/** What Auto suggests: the brightness that brings the average tone of a dark or bright photo to a normal level. The others are left to the user. */
export function suggestAdjust({ data, width, height, channels }: Pixels): AdjustSettings | null {
    let sum = 0;
    let count = 0;
    const step = Math.max(1, Math.floor((width * height) / 40000));
    for (let p = 0; p < width * height; p += step) {
        const i = p * channels;
        sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        count++;
    }
    const mean = Math.max(sum / count, 1) / 255;
    // Mean through the gamma lands on 0.42 (the average of a well-exposed photo, a little dark); a gamma of 1.0 leaves it alone.
    const gamma = Math.log(0.42) / Math.log(Math.min(mean, 0.99));
    return normalizeAdjust({ brightness: Math.min(100, Math.max(-60, brightnessOf(gamma))) });
}
