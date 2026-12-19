import { CastSettingsRequest, CastSlideshowState, CastStartRequest } from "@pic/common";
import { AppErrorV2, AppLogger, CastDeviceFound, CastSender } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { castImageSigner } from "./cast-image-signature";

const LOG = "PicCast";
/** A photo the device cannot show is skipped; this many in a row means the device is the problem. */
const MAX_FAILURES_IN_A_ROW = 3;

/**
 * One slideshow on one Chromecast. Connects to the device, sends the photos one after the other, `intervalSec` apart, and
 * handles play, pause, next and previous. It skips a photo the device cannot show and gives up when the device is the
 * problem. It knows nothing about other devices, the database or the WebSocket: it reports through `onChange` and `onEnded`.
 */
export class CastSlideshow {
    private sender?: CastSender;
    private pos: number;
    private playing = true;
    private photoId?: number;
    private timer?: NodeJS.Timeout;
    private failures = 0;
    private ended = false;
    private error?: string;

    constructor(
        private readonly device: CastDeviceFound,
        private readonly request: CastStartRequest,
        private readonly baseUrl: string,
        private readonly onChange: () => void,
        private readonly onEnded: () => void
    ) {
        this.pos = Math.min(request.start, request.photoIds.length - 1);
    }

    get photoIds(): number[] {
        return this.request.photoIds;
    }

    get state(): CastSlideshowState {
        return {
            deviceId: this.device.id,
            deviceName: this.device.name,
            photoId: this.photoId,
            pos: this.pos,
            total: this.request.photoIds.length,
            playing: this.playing,
            intervalSec: this.request.intervalSec,
            loop: this.request.loop,
            error: this.error,
        };
    }

    async start() {
        const sender = new CastSender(this.device, (reason) => this.finish(reason), LOG);
        this.sender = sender;
        try {
            await sender.connect();
        } catch (error) {
            this.finish((error as Error).message);
            throw new AppErrorV2({ code: ErrorCodes.UNREACHABLE, message: `Could not reach ${this.device.name}`, params: { device: this.device.name }, originalError: error as Error });
        }
        void this.show();
    }

    /** A new interval counts from now. */
    configure({ intervalSec, loop }: CastSettingsRequest) {
        this.request.intervalSec = intervalSec;
        this.request.loop = loop;
        if (this.photoId !== undefined) this.schedule();
    }

    play() {
        if (this.playing) return;
        this.playing = true;
        this.schedule();
        this.onChange();
    }

    pause() {
        if (!this.playing) return;
        this.playing = false;
        clearTimeout(this.timer);
        this.onChange();
    }

    next() {
        const last = this.pos + 1 >= this.request.photoIds.length;
        if (last && !this.request.loop) {
            this.pause();
            return;
        }
        this.pos = last ? 0 : this.pos + 1;
        void this.show();
    }

    previous() {
        const first = this.pos === 0;
        if (first && !this.request.loop) return;
        this.pos = first ? this.request.photoIds.length - 1 : this.pos - 1;
        void this.show();
    }

    /** Back to the first photo, playing (also after the show reached its end and paused). */
    restart() {
        this.pos = 0;
        this.playing = true;
        void this.show();
    }

    /** Stops the app on the device, which returns it to its backdrop. */
    stop() {
        if (this.ended) return;
        this.ended = true;
        clearTimeout(this.timer);
        this.sender?.stop();
        this.onEnded();
    }

    /** Lets go without stopping the app: a new show takes the device over, and launching the app that runs joins it. A stop here would shut the app down under the new show. */
    release() {
        if (this.ended) return;
        this.ended = true;
        clearTimeout(this.timer);
        this.sender?.close();
        this.onEnded();
    }

    /** The device went away, or could not go on. */
    private finish(reason: string) {
        if (this.ended) return;
        this.ended = true;
        clearTimeout(this.timer);
        this.sender?.close();
        this.error = reason;
        this.onEnded();
    }

    private async show() {
        clearTimeout(this.timer);
        const id = this.request.photoIds[this.pos];
        const { exp, sig } = castImageSigner.sign(String(id));
        try {
            await this.sender?.load({ url: `${this.baseUrl}/api/cast/image/${id}?exp=${exp}&sig=${sig}`, contentType: "image/webp" });
        } catch (error) {
            if (this.ended) return;
            AppLogger.warn(undefined, { message: `[${LOG}] ${this.device.name} could not show photo ${id}`, error });
            if (++this.failures >= MAX_FAILURES_IN_A_ROW) {
                this.finish("The Chromecast could not show the photos");
                return;
            }
            // Skip it, but not past the end of a show that does not loop.
            if (this.pos + 1 < this.request.photoIds.length || this.request.loop) {
                this.pos = (this.pos + 1) % this.request.photoIds.length;
                void this.show();
            } else {
                this.pause();
            }
            return;
        }
        if (this.ended) return;
        this.failures = 0;
        this.photoId = id;
        this.onChange();
        this.schedule();
    }

    private schedule() {
        clearTimeout(this.timer);
        if (this.playing) {
            this.timer = setTimeout(() => this.next(), this.request.intervalSec * 1000);
        }
    }
}
