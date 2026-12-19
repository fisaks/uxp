import { useState } from "react";
import { SlideEffect } from "./slideEffects";

const KEY = "pic.slideshow";

export const INTERVALS = [3, 5, 10] as const;

export type SlideshowSettings = {
    /** Seconds each photo stays. */
    interval: (typeof INTERVALS)[number];
    shuffle: boolean;
    loop: boolean;
    /** Caption and date over the photo. */
    captions: boolean;
    effect: SlideEffect;
};

const DEFAULTS: SlideshowSettings = { interval: 5, shuffle: false, loop: true, captions: false, effect: "fade" };

const read = (): SlideshowSettings => {
    try {
        return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
    } catch {
        return DEFAULTS;
    }
};

/** Slideshow choices (interval, shuffle, loop, captions): per browser. */
export const useSlideshowSettings = (): [SlideshowSettings, (change: Partial<SlideshowSettings>) => void] => {
    const [settings, setState] = useState(read);
    return [
        settings,
        (change) => {
            const next = { ...settings, ...change };
            localStorage.setItem(KEY, JSON.stringify(next));
            setState(next);
        },
    ];
};
