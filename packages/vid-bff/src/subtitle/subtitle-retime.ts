import { Retiming } from "./subtitle-resync";

/** A line of a subtitle: when it is shown in the file, and when it should be shown in the video. Seconds. */
export type RetimePoint = { from: number; to: number };

/** Two lines closer than this give no stable stretch: a slip of a second would change the speed by a few per cent. */
const MIN_LINE_DISTANCE = 60;

/** The stretch of a real fix is a frame rate change, 4 % at most; this leaves room for a rip that is cut differently. */
const MAX_STRETCH = 0.15;

/**
 * The retiming that moves the first line to where it should be, and with a last line stretches the subtitle so that it lands where it
 * should too. Returns undefined when the two lines are too close together or the stretch is not a believable one.
 */
export const retimingFromPoints = (first: RetimePoint, last?: RetimePoint): Pick<Retiming, "a" | "b"> | undefined => {
    if (!last) {
        return { a: 1, b: first.to - first.from };
    }
    if (last.from - first.from < MIN_LINE_DISTANCE) {
        return undefined;
    }
    const a = (last.to - first.to) / (last.from - first.from);
    if (Math.abs(a - 1) > MAX_STRETCH) {
        return undefined;
    }
    return { a, b: first.to - a * first.from };
};
