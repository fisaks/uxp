import { FlashbackMusicMode, FlashbackTiming } from "@pic/common";

/** The shortest slot the automatic one can be (the same as the lowest the user can type). */
export const MIN_SLOT_SEC = 0.5;
/** The slot when there is no music to decide it. */
export const DEFAULT_SLOT_SEC = 4;
/** Overlap between two songs (and at the loop join), seconds. */
export const AUDIO_CROSSFADE_SEC = 2;
/** The music fades out over the last part of the video, at most this long (and at most a quarter of the video). */
export const MAX_FADE_OUT_SEC = 3;
/** The loop case counts as "ends by itself" when the list ends this close to the end of the video. */
const END_TOLERANCE_SEC = 0.1;

export type TimingInput = {
    photoCount: number;
    /** Song lengths in list order. */
    songSecs: number[];
    /** Null: automatic. */
    slotSec: number | null;
    audioCrossfadeSec?: number;
};

/** The overlap of two neighbours: never more than half of the shorter one, so a very short song cannot be eaten by it. */
export const overlapSec = (a: number, b: number, crossfade: number): number => Math.min(crossfade, a / 2, b / 2);

/** Start of every song in one pass of the list, and the length of the pass. Song k starts where song k-1 ends minus the overlap. */
export const songLayout = (songSecs: number[], crossfade: number): { starts: number[]; totalSec: number } => {
    const starts: number[] = [];
    let end = 0;
    songSecs.forEach((sec, i) => {
        const start = i === 0 ? 0 : end - overlapSec(songSecs[i - 1], sec, crossfade);
        starts.push(start);
        end = start + sec;
    });
    return { starts, totalSec: end };
};

export const computeTiming = (input: TimingInput): FlashbackTiming => {
    const crossfade = input.audioCrossfadeSec ?? AUDIO_CROSSFADE_SEC;
    const { photoCount, songSecs } = input;
    const { totalSec: musicSec } = songLayout(songSecs, crossfade);
    const manual = input.slotSec !== null;

    if (photoCount === 0) {
        return { photoCount, slotSec: input.slotSec ?? DEFAULT_SLOT_SEC, autoSlotSec: null, manualSlot: manual, lengthSec: 0, musicSec, music: "none", loopPoints: [], fadeStartSec: null };
    }

    if (songSecs.length === 0) {
        const slotSec = input.slotSec ?? DEFAULT_SLOT_SEC;
        return { photoCount, slotSec, autoSlotSec: DEFAULT_SLOT_SEC, manualSlot: manual, lengthSec: photoCount * slotSec, musicSec: 0, music: "none", loopPoints: [], fadeStartSec: null };
    }

    const autoSlotSec = Math.max(MIN_SLOT_SEC, musicSec / photoCount);
    const slotSec = input.slotSec ?? autoSlotSec;
    const lengthSec = photoCount * slotSec;
    const fadeStart = lengthSec - Math.min(MAX_FADE_OUT_SEC, lengthSec / 4);

    if (Math.abs(lengthSec - musicSec) <= END_TOLERANCE_SEC) {
        return { photoCount, slotSec, autoSlotSec, manualSlot: manual, lengthSec, musicSec, music: "ends-together", loopPoints: [], fadeStartSec: null };
    }
    if (lengthSec < musicSec) {
        return { photoCount, slotSec, autoSlotSec, manualSlot: manual, lengthSec, musicSec, music: "fades", loopPoints: [], fadeStartSec: fadeStart };
    }

    // Music is shorter: the whole list starts over, overlapped by the crossfade at the join. m passes last m*period + overlap.
    const join = overlapSec(songSecs[songSecs.length - 1], songSecs[0], crossfade);
    const period = musicSec - join;
    // Fewest passes that cover the video; the last one may be cut (then it fades) or end right at L.
    const passes = Math.max(2, Math.ceil((lengthSec - join - END_TOLERANCE_SEC) / period));
    const loopPoints: number[] = [];
    for (let k = 1; k < passes; k++) loopPoints.push(k * period);
    const endsBySelf = Math.abs(passes * period + join - lengthSec) <= END_TOLERANCE_SEC;
    const music: FlashbackMusicMode = "loops";
    return { photoCount, slotSec, autoSlotSec, manualSlot: manual, lengthSec, musicSec, music, loopPoints, fadeStartSec: endsBySelf ? null : fadeStart };
};
