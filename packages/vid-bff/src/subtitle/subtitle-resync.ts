import { Cue } from "./subtitle-cues";

/** `t' = a * t + b`: how the times of a downloaded subtitle are changed to fit the video. */
export type Retiming = { a: number; b: number; /** Share of the cue starts that land on a cue start of the reference, 0..1. */ score: number };

/** A fit this good is a sync. Cues of unrelated timing land on a reference start by chance about 0.3 of the time. */
export const SYNCED_SCORE = 0.5;

/** A fit of fewer cues than this is luck: a handful of cues finds a match at some offset whatever they are. */
export const MIN_CUES = 20;

/** Two cue starts that are this close, in seconds, are the same moment of speech. */
const MATCH_WINDOW = 0.5;

/** A PAL rip of a film made for 23.976 fps cinema runs 4 % fast, and the other way round. */
const FRAME_RATE_RATIOS = [1, 25 / 23.976, 23.976 / 25, 25 / 24, 24 / 25];

const COARSE = { ratioSpread: 0.003, ratioStep: 0.0002, offsetRange: 40, offsetStep: 0.25 };
const FINE = { ratioSpread: 0.0004, ratioStep: 0.00002, offsetRange: 0.4, offsetStep: 0.02 };

/** Share of the starts, after retiming, that are within the window of a start in the sorted `reference`. */
const matchShare = (starts: number[], reference: number[], a: number, b: number): number => {
    let hits = 0;
    for (const start of starts) {
        const t = a * start + b;
        let lo = 0;
        let hi = reference.length - 1;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (reference[mid] < t) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        const nearest = Math.min(Math.abs(reference[lo] - t), lo > 0 ? Math.abs(reference[lo - 1] - t) : Infinity);
        if (nearest < MATCH_WINDOW) {
            hits++;
        }
    }
    return hits / starts.length;
};

/**
 * Finds the retiming that makes a downloaded subtitle fit the video, using a subtitle of another language of the same video as the
 * timing reference. The translations differ in words but speech starts at the same moments, so the cue starts are matched, not the text.
 * Returns undefined when the downloaded subtitle has fewer than `MIN_CUES` cues or the reference has none.
 */
export const findRetiming = (downloaded: Cue[], reference: Cue[]): Retiming | undefined => {
    if (downloaded.length < MIN_CUES || reference.length === 0) {
        return undefined;
    }
    const starts = downloaded.map((cue) => cue.start);
    const refStarts = reference.map((cue) => cue.start).sort((x, y) => x - y);
    let best: Retiming = { a: 1, b: 0, score: -1 };

    const search = (centerA: number, centerB: number, grid: typeof COARSE, ratioScale: number) => {
        for (let da = -grid.ratioSpread; da <= grid.ratioSpread; da += grid.ratioStep) {
            const a = centerA * (1 + da) * ratioScale;
            for (let b = centerB - grid.offsetRange; b <= centerB + grid.offsetRange; b += grid.offsetStep) {
                const score = matchShare(starts, refStarts, a, b);
                if (score > best.score) {
                    best = { a, b, score };
                }
            }
        }
    };

    for (const ratio of FRAME_RATE_RATIOS) {
        search(1, 0, COARSE, ratio);
    }
    search(best.a, best.b, FINE, 1);
    return best;
};

export const applyRetiming = (cues: Cue[], { a, b }: Pick<Retiming, "a" | "b">): Cue[] =>
    cues.map((cue) => ({ ...cue, start: Math.max(0, a * cue.start + b), end: Math.max(0, a * cue.end + b) }));
