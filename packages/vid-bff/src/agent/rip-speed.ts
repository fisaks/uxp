import { RipSpeed } from "@vid/common";

/** The speed is the progress over the last 20 seconds: MakeMKV says whole percents at best, which is too coarse for a shorter time. */
const WINDOW_MS = 20_000;
/** Less time than this between the oldest and the newest sample is too little to say anything. */
const MIN_SPAN_MS = 5_000;

/** Tells how fast a title is being read from its progress samples, and how long the rest of it takes. One meter per title. */
export class RipSpeedMeter {
    private samples: Array<{ at: number; percent: number }> = [];

    /** `totalBytes` is the size of the title as the scan said. Undefined until the samples say something. */
    add(at: number, percent: number, totalBytes: number): RipSpeed | undefined {
        this.samples = [...this.samples.filter((sample) => at - sample.at <= WINDOW_MS && sample.percent <= percent), { at, percent }];
        const oldest = this.samples[0];
        if (at - oldest.at < MIN_SPAN_MS || percent <= oldest.percent) {
            return undefined;
        }
        const bytesPerSecond = (((percent - oldest.percent) / 100) * totalBytes) / ((at - oldest.at) / 1000);
        return { bytesPerSecond, remainingSeconds: (((100 - percent) / 100) * totalBytes) / bytesPerSecond };
    }
}
