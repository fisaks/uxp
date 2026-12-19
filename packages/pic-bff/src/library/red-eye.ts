import { RedEyeSpot } from "@pic/common";

/** Raw pixels, `channels` bytes per pixel (R, G, B first), rows top to bottom. */
export type Pixels = { data: Buffer; width: number; height: number; channels: number };

/**
 * What each strength (-2 .. 2, 0 normal) means. `strong`: red over green or blue for a pixel to start the search for the red area.
 * `skin`: below this ratio a pixel is left alone when fixing, `eye`: from this it is fully fixed. `margin`: the fix circle as a multiple of the red area.
 * Skin lit by a flash is 1.2-1.5, a red pupil 3 and more.
 */
const LEVELS: Record<number, { strong: number; skin: number; eye: number; margin: number }> = {
    [-2]: { strong: 2.2, skin: 1.9, eye: 2.8, margin: 1.1 },
    [-1]: { strong: 2.0, skin: 1.7, eye: 2.5, margin: 1.15 },
    [0]: { strong: 1.8, skin: 1.5, eye: 2.2, margin: 1.2 },
    // Stronger fixes do not search for the red area more loosely (it would grow out over the skin), they take more of what is around it.
    [1]: { strong: 1.8, skin: 1.4, eye: 2.0, margin: 1.3 },
    [2]: { strong: 1.8, skin: 1.3, eye: 1.8, margin: 1.45 },
};
const level = (strength = 0) => LEVELS[strength] ?? LEVELS[0];

/** For a circle of the user's size: the red over green or blue where a pixel starts to be darkened (it is fully darkened 0.3 above). A pupil can be as warm as skin, so this is low; the circle is what keeps the skin out. */
const MANUAL_START: Record<number, number> = { [-2]: 1.35, [-1]: 1.25, [0]: 1.15, [1]: 1.1, [2]: 1.05 };

/** How far from the tap the red area may be, as a fraction of the long side (about 70 px on a 2272 px photo). */
const SEARCH = 0.03;

/**
 * Finds the red area nearest to a tap and returns it as a spot, or null when there is nothing red close to the tap. The area is grown
 * from the strongly red pixel nearest to the tap, and not beyond the search distance, so red skin around the eye is not taken along.
 */
export function findRedEye({ data, width, height, channels }: Pixels, tapX: number, tapY: number, strength = 0): RedEyeSpot | null {
    const { strong: strongRatio, margin } = level(strength);
    const long = Math.max(width, height);
    const reach = Math.max(12, Math.round(SEARCH * long));
    const cx = Math.round(tapX * width);
    const cy = Math.round(tapY * height);
    const x0 = Math.max(0, cx - reach);
    const x1 = Math.min(width - 1, cx + reach);
    const y0 = Math.max(0, cy - reach);
    const y1 = Math.min(height - 1, cy + reach);
    const strong = (x: number, y: number): boolean => {
        const i = (y * width + x) * channels;
        return data[i] >= 80 && data[i] > strongRatio * Math.max(data[i + 1], data[i + 2]);
    };

    let seed: [number, number] | null = null;
    let best = Infinity;
    for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
            const d = (x - cx) ** 2 + (y - cy) ** 2;
            if (d < best && d <= reach * reach && strong(x, y)) {
                best = d;
                seed = [x, y];
            }
        }
    }
    if (!seed) return null;

    // Flood fill (4 neighbours) over strongly red pixels inside the search square.
    const seen = new Uint8Array(width * height);
    const stack = [seed[1] * width + seed[0]];
    seen[stack[0]] = 1;
    const area: number[] = [];
    let sumX = 0;
    let sumY = 0;
    while (stack.length) {
        const p = stack.pop()!;
        const x = p % width;
        const y = (p - x) / width;
        area.push(p);
        sumX += x;
        sumY += y;
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue;
            const q = ny * width + nx;
            if (seen[q] || !strong(nx, ny)) continue;
            seen[q] = 1;
            stack.push(q);
        }
    }
    if (area.length < 4) return null; // a speck, not an eye

    const mx = sumX / area.length;
    const my = sumY / area.length;
    let radius = 0;
    for (const p of area) {
        const x = p % width;
        radius = Math.max(radius, Math.hypot(x - mx, (p - x) / width - my));
    }
    // A little more than the red area, for its fringe.
    const spot: RedEyeSpot = { x: (mx + 0.5) / width, y: (my + 0.5) / height, r: (radius * margin + 1.5) / long };
    return strength ? { ...spot, s: strength } : spot;
}

/**
 * Takes the red out of the fixed spots, in place. A pixel is changed in proportion to how red it is (smoothly, so the pink edge of the
 * pupil is half fixed and skin is not touched), and towards the larger of green and blue, which makes it neutral and not tinted. A white
 * catch-light is not red and stays. The edge of the circle is feathered. The spot's strength sets how red a pixel has to be.
 */
export function applyRedEye({ data, width, height, channels }: Pixels, spots: RedEyeSpot[]): void {
    const long = Math.max(width, height);
    for (const spot of spots) {
        const { skin, eye } = level(spot.s);
        const start = MANUAL_START[spot.s ?? 0] ?? MANUAL_START[0];
        const cx = spot.x * width;
        const cy = spot.y * height;
        const rad = spot.r * long;
        const xa = Math.max(0, Math.floor(cx - rad));
        const xb = Math.min(width - 1, Math.ceil(cx + rad));
        const ya = Math.max(0, Math.floor(cy - rad));
        const yb = Math.min(height - 1, Math.ceil(cy + rad));
        for (let y = ya; y <= yb; y++) {
            for (let x = xa; x <= xb; x++) {
                const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
                if (d > rad) continue;
                const i = (y * width + x) * channels;
                const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
                const other = Math.max(g, b);
                const ratio = r / Math.max(other, 1);
                const t = spot.m ? Math.min(1, Math.max(0, (ratio - start) / 0.3)) : Math.min(1, Math.max(0, (ratio - skin) / (eye - skin)));
                if (t === 0) continue;
                const feather = d <= rad * 0.7 ? 1 : (rad - d) / (rad * 0.3);
                const weight = t * t * (3 - 2 * t) * feather;
                if (spot.m) {
                    // A dark pupil: every channel towards half of the darkest one.
                    const dark = Math.min(r, g, b) * 0.5;
                    data[i] = Math.round(r + (dark - r) * weight);
                    data[i + 1] = Math.round(g + (dark - g) * weight);
                    data[i + 2] = Math.round(b + (dark - b) * weight);
                } else data[i] = Math.round(r + (other - r) * weight);
            }
        }
    }
}
