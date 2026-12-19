import { In } from "typeorm";
import { photoRepo } from "../db/repositories";
import { toTimelinePhoto } from "../library/photo-view";
import { CastDevice, CastDevices, CastSettingsRequest, CastSlideshowState, CastStartRequest, TimelinePhoto } from "@pic/common";
import { AppErrorV2, CastDeviceFound, CastDiscovery } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { WebSocket } from "ws";
import { picConfig } from "../pic.config";
import { PicServerWebSocketManager } from "../ws/PicServerWebSocketManager";
import { CastSlideshow } from "./cast-slideshow";

const CAST_TOPIC = "cast";
const LOG = "PicCast";

/**
 * Keeps the Chromecast slideshows of PIC: finds the devices, holds one `CastSlideshow` per device (a new one replaces
 * the old), loads the photos of a show from the database, and pushes every state change to the browsers over WebSocket.
 */
class CastSlideshowService {
    private readonly discovery = new CastDiscovery(LOG);
    private readonly shows = new Map<string, CastSlideshow>();

    start() {
        if (picConfig.publicBaseUrl) {
            this.discovery.start();
        }
    }

    stopAll() {
        this.discovery.stop();
        this.shows.forEach((show) => show.stop());
    }

    devices(): CastDevices {
        const devices: CastDevice[] = this.discovery.list().map(({ id, name, model }) => ({ id, name, model }));
        return { configured: !!picConfig.publicBaseUrl, devices };
    }

    states(): CastSlideshowState[] {
        return [...this.shows.values()].map((show) => show.state);
    }

    subscribe(socket: WebSocket): CastSlideshowState[] {
        PicServerWebSocketManager.getInstance().joinTopic(socket, CAST_TOPIC);
        return this.states();
    }

    /** Starts the slideshow on each device, in the place of what runs there. Devices that cannot be reached are reported when none can. */
    async startShows(request: CastStartRequest): Promise<CastSlideshowState[]> {
        const baseUrl = picConfig.publicBaseUrl;
        if (!baseUrl) {
            throw new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "Casting is not set up: PIC_PUBLIC_BASE_URL is missing" });
        }
        const devices = request.deviceIds.map((id) => {
            const device = this.discovery.get(id);
            if (!device) {
                throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such Chromecast", params: { resource: "device" } });
            }
            return device;
        });
        if (request.start >= request.photoIds.length) {
            throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "The start is past the last photo", params: { field: "start" } });
        }
        const results = await Promise.allSettled(devices.map((device) => this.startOn(device, request, baseUrl)));
        const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed && results.every((r) => r.status === "rejected")) {
            throw failed.reason;
        }
        return this.states();
    }

    configure(deviceId: string, settings: CastSettingsRequest): CastSlideshowState[] {
        this.show(deviceId).configure(settings);
        return this.states();
    }

    /** The photos of the show in play order, for a page that takes the show over. */
    async photosOf(deviceId: string): Promise<TimelinePhoto[]> {
        const ids = this.show(deviceId).photoIds;
        const found = new Map((await photoRepo().find({ where: { id: In(ids) } })).map((p) => [p.id, toTimelinePhoto(p)]));
        // A photo trashed meanwhile is missing here, which shifts the positions after it for the page.
        return ids.map((id) => found.get(id)).filter((p): p is TimelinePhoto => !!p);
    }

    private show(deviceId: string): CastSlideshow {
        const show = this.shows.get(deviceId);
        if (!show) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "No slideshow runs on that Chromecast", params: { resource: "slideshow" } });
        }
        return show;
    }

    command(deviceId: string, action: "play" | "pause" | "next" | "previous" | "restart" | "stop"): CastSlideshowState[] {
        this.show(deviceId)[action]();
        return this.states();
    }

    private async startOn(device: CastDeviceFound, request: CastStartRequest, baseUrl: string) {
        this.shows.get(device.id)?.release();
        const show = new CastSlideshow(
            device,
            request,
            baseUrl,
            () => this.publish(),
            () => this.ended(device.id, show)
        );
        this.shows.set(device.id, show);
        await show.start();
    }

    private ended(deviceId: string, show: CastSlideshow) {
        if (this.shows.get(deviceId) === show) {
            this.shows.delete(deviceId);
        }
        // A show that failed is pushed once more, with its error, so the page can tell why it is gone.
        this.publish(show.state.error ? [show.state] : []);
    }

    private publish(failed: CastSlideshowState[] = []) {
        PicServerWebSocketManager.getInstance().broadcastToTopic(CAST_TOPIC, { action: "cast_state", success: true, payload: [...this.states(), ...failed] });
    }
}

export const castSlideshowService = new CastSlideshowService();
