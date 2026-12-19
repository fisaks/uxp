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

/** The long side the sharpen radius is set for; other sizes get the same radius as a share of the photo. */
const SHARPEN_REFERENCE_LONG = 2272;

/**
 * The sharpen settings for sharpness 1..100 (sharp's `sharpen`) on an image with this long side: for a slightly soft photo; a blurred one
 * only gets halos. The radius grows with the slider (0.8 to 1.5 px on a 2272 px image) and with the image, so the drag preview, the
 * preview and the full size look alike, and a large photo (where softness spans more pixels) still shows it fitted to the screen.
 * Null when the radius comes out under 0.5 px: raising it would sharpen a small image (a thumbnail) far more than its share, and
 * shrinking already makes it look sharp.
 */
export const sharpenOptions = (sharpness: number, long: number) => {
    const s = sharpness / 100;
    const sigma = (0.8 + 0.7 * s) * (long / SHARPEN_REFERENCE_LONG);
    return sigma < 0.5 ? null : { sigma: Math.min(4, sigma), m1: 0.2 + 1.3 * s, m2: 0.3 + 1.7 * s };
};

/** Average tone (0..1) under which Auto thinks a photo is too dark. */
const DARK_BELOW = 0.3;

/** The tone Auto aims the average at: a little dark, so a dark scene (evening, indoors) still looks like one. */
const AUTO_TARGET = 0.35;

/** The most Auto lifts: more turns a dark scene grey and flat; the user can go further by hand. */
const AUTO_MAX_BRIGHTNESS = 40;

/** What Auto suggests: a lift of a dark photo towards a normal level (at most AUTO_MAX_BRIGHTNESS); null when it looks fine. The others are left to the user. */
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
    // Only a dark photo is lifted. Bright ones (snow, beach) are often right as they are, and a photo near the middle is fine.
    if (mean >= DARK_BELOW) return null;
    const gamma = Math.log(AUTO_TARGET) / Math.log(mean);
    return normalizeAdjust({ brightness: Math.min(AUTO_MAX_BRIGHTNESS, brightnessOf(gamma)) });
}
