import { Channel, Client } from "castv2";
import { AppLogger } from "../utils/AppLogger";
import { CastDeviceFound } from "./cast-discovery";

const CAST_PORT = 8009;
const SENDER = "sender-0";
const RECEIVER = "receiver-0";
const NS_CONNECTION = "urn:x-cast:com.google.cast.tp.connection";
const NS_HEARTBEAT = "urn:x-cast:com.google.cast.tp.heartbeat";
const NS_RECEIVER = "urn:x-cast:com.google.cast.receiver";
const NS_MEDIA = "urn:x-cast:com.google.cast.media";
/** The Default Media Receiver: plays a URL, has no UI of its own. */
const DEFAULT_MEDIA_RECEIVER = "CC1AD845";

const HEARTBEAT_INTERVAL_MS = 5000;
// No answer to the pings for this long means the connection is dead, as when the device loses power.
const HEARTBEAT_TIMEOUT_MS = 15000;
const STATUS_POLL_MS = 5000;
// From the first connection attempt until the receiver app runs, and from a load until it answers.
const CONNECT_TIMEOUT_MS = 20000;
const LOAD_TIMEOUT_MS = 20000;

/** What to show: the Chromecast fetches the URL itself. */
export type CastMedia = {
    url: string;
    contentType: string;
    title?: string;
};

type Pending = { resolve: () => void; reject: (error: Error) => void; timer: NodeJS.Timeout };

/**
 * One connection to one Chromecast that runs the Default Media Receiver, for what is loaded one item after the other, such as
 * the photos of a slideshow. It does not follow the playback: a load is done when the receiver answers it.
 * `onClosed` is called once when the connection ends by itself: the device stopped answering, or another app took it.
 * It is not called after `stop()` or `close()`.
 */
export class CastSender {
    private client?: Client;
    private receiver?: Channel;
    private media?: Channel;
    private timers: NodeJS.Timeout[] = [];
    private lastPong = Date.now();
    private requestId = 100;
    private sessionId?: string;
    private appSeen = false;
    private closed = false;
    private onReady?: { resolve: () => void; reject: (error: Error) => void };
    private readonly pending = new Map<number, Pending>();

    constructor(
        private readonly device: CastDeviceFound,
        private readonly onClosed: (reason: string) => void,
        private readonly logName = "Cast"
    ) {}

    /** Connects and launches the receiver app, which replaces what the device runs. Resolves when it can be loaded. */
    connect(): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => this.failConnect("The Chromecast did not start"), CONNECT_TIMEOUT_MS);
            this.onReady = {
                resolve: () => {
                    clearTimeout(timer);
                    resolve();
                },
                reject: (error) => {
                    clearTimeout(timer);
                    reject(error);
                },
            };
            const client = new Client();
            this.client = client;
            client.on("error", (error) => client === this.client && this.lost("Could not reach the Chromecast", error));
            client.on("close", () => client === this.client && this.lost("The connection to the Chromecast closed"));
            client.connect({ host: this.device.host, port: CAST_PORT }, () => this.open(client));
        });
    }

    /** Shows the item. Resolves when the receiver has taken it, rejects when it could not play it. */
    load(item: CastMedia): Promise<void> {
        const media = this.media;
        if (!media || this.closed) {
            return Promise.reject(new Error("Not connected to the Chromecast"));
        }
        return this.request(media, {
            type: "LOAD",
            autoplay: true,
            media: {
                contentId: item.url,
                contentType: item.contentType,
                streamType: "BUFFERED",
                metadata: { metadataType: 0, title: item.title ?? "" },
            },
        });
    }

    /** Stops the app on the Chromecast, which returns it to its backdrop, and lets go. */
    stop() {
        if (this.receiver && this.sessionId && !this.closed) {
            try {
                this.receiver.send({ type: "STOP", sessionId: this.sessionId, requestId: this.requestId++ });
            } catch {
                // The connection is gone anyway.
            }
        }
        this.close();
    }

    /** Lets go of the Chromecast and leaves what it shows. */
    close() {
        this.closed = true;
        this.cleanup(new Error("The connection was closed"));
    }

    private open(client: Client) {
        this.lastPong = Date.now();
        const connection = client.createChannel(SENDER, RECEIVER, NS_CONNECTION, "JSON");
        const heartbeat = client.createChannel(SENDER, RECEIVER, NS_HEARTBEAT, "JSON");
        const receiver = client.createChannel(SENDER, RECEIVER, NS_RECEIVER, "JSON");
        this.receiver = receiver;
        connection.send({ type: "CONNECT" });
        heartbeat.on("message", (data) => {
            if (data?.type === "PONG") {
                this.lastPong = Date.now();
            } else if (data?.type === "PING") {
                // The device checks that we are alive too, and drops the connection of a sender that does not answer.
                try {
                    heartbeat.send({ type: "PONG" });
                } catch {
                    // The connection is going away; the close is reported on its own.
                }
            }
        });
        receiver.on("message", (data) => {
            if (data?.type === "RECEIVER_STATUS") {
                this.onReceiverStatus(data.status?.applications ?? []);
            }
        });
        this.timers.push(
            setInterval(() => {
                if (Date.now() - this.lastPong > HEARTBEAT_TIMEOUT_MS) {
                    this.lost("The Chromecast stopped answering");
                    return;
                }
                this.send(heartbeat, { type: "PING" });
            }, HEARTBEAT_INTERVAL_MS),
            // A connection that only sits idle between loads is easy for the device to let go of: asking for the status keeps it busy.
            setInterval(() => this.media && this.send(this.media, { type: "GET_STATUS" }), STATUS_POLL_MS)
        );
        this.send(receiver, { type: "LAUNCH", appId: DEFAULT_MEDIA_RECEIVER });
    }

    private onReceiverStatus(applications: { appId?: string; transportId?: string; sessionId?: string }[]) {
        const app = applications.find((a) => a.appId === DEFAULT_MEDIA_RECEIVER && a.transportId);
        if (!app) {
            // Before the launch has answered there is no app yet. After, something else took the device, or it was stopped elsewhere.
            if (this.appSeen) {
                this.lost("Another app took the Chromecast");
            }
            return;
        }
        this.appSeen = true;
        this.sessionId = app.sessionId;
        if (!this.media && this.client && app.transportId) {
            const connection = this.client.createChannel(SENDER, app.transportId, NS_CONNECTION, "JSON");
            const media = this.client.createChannel(SENDER, app.transportId, NS_MEDIA, "JSON");
            this.media = media;
            connection.send({ type: "CONNECT" });
            media.on("message", (data) => this.onMediaMessage(data));
            this.onReady?.resolve();
            this.onReady = undefined;
        }
    }

    private onMediaMessage(data: { type?: string; requestId?: number; reason?: string; status?: { playerState?: string; idleReason?: string }[] }) {
        const id = data?.requestId;
        const pending = id !== undefined ? this.pending.get(id) : undefined;
        if (!pending || id === undefined) {
            return;
        }
        if (data.type === "LOAD_FAILED" || data.type === "INVALID_REQUEST" || data.type === "LOAD_CANCELLED") {
            this.settle(id, new Error(`The Chromecast could not show it (${data.reason ?? data.type})`));
        } else if (data.type === "MEDIA_STATUS") {
            const status = data.status?.[0];
            if (status?.playerState === "IDLE" && status.idleReason === "ERROR") {
                this.settle(id, new Error("The Chromecast could not show it"));
            } else if (status?.playerState) {
                this.settle(id);
            }
        }
    }

    private request(channel: Channel, message: object): Promise<void> {
        return new Promise<void>((resolve, reject) => {
            const id = this.requestId++;
            const timer = setTimeout(() => this.settle(id, new Error("The Chromecast did not answer")), LOAD_TIMEOUT_MS);
            this.pending.set(id, { resolve, reject, timer });
            try {
                channel.send({ ...message, requestId: id });
            } catch (error) {
                this.settle(id, error as Error);
            }
        });
    }

    private settle(id: number, error?: Error) {
        const pending = this.pending.get(id);
        if (!pending) {
            return;
        }
        this.pending.delete(id);
        clearTimeout(pending.timer);
        if (error) {
            pending.reject(error);
        } else {
            pending.resolve();
        }
    }

    private send(channel: Channel, message: object) {
        try {
            channel.send({ ...message, requestId: this.requestId++ });
        } catch (error) {
            this.lost("The Chromecast did not take the command", error);
        }
    }

    private failConnect(reason: string) {
        if (this.closed) {
            return;
        }
        this.closed = true;
        this.cleanup(new Error(reason));
    }

    /** The connection ended by itself. */
    private lost(reason: string, cause?: unknown) {
        if (this.closed) {
            return;
        }
        this.closed = true;
        AppLogger.warn(undefined, { message: `[${this.logName}] ${this.device.name}: ${reason}`, error: cause });
        this.cleanup(new Error(reason));
        this.onClosed(reason);
    }

    private cleanup(error: Error) {
        this.timers.forEach((timer) => clearInterval(timer));
        this.timers = [];
        this.onReady?.reject(error);
        this.onReady = undefined;
        [...this.pending.keys()].forEach((id) => this.settle(id, error));
        const client = this.client;
        this.client = undefined;
        try {
            client?.close();
        } catch {
            // Already closed.
        }
    }
}
