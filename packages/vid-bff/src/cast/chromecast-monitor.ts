import { ChromecastsState } from "@vid/common";
import { AppErrorV2, AppLogger } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import axios from "axios";
import { WebSocket } from "ws";
import { VideoServerWebSocketManager } from "../ws/VideoServerWebSocketManager";
import { FoundDevice } from "./cast-discovery";
import { castConfig } from "./cast.config";
import { CastDeviceSettings } from "./cast-device-settings";
import { ChromecastWatcher } from "./chromecast-watcher";
import { TvPower } from "./tv-power";

const CHROMECASTS_TOPIC = "chromecasts";

/**
 * Every Chromecast found on the network, watched with what plays on it whoever cast it (Spotify, YouTube, VID).
 * Status, play/pause/seek/stop, reboot and TV power pairing. Knows nothing of sessions or queues; CastService owns it
 * and is the one that decides when a cast wakes or switches off a TV.
 */
export class ChromecastMonitor {
    private readonly watchers = new Map<string, ChromecastWatcher>();
    private last = "";
    private readonly tvPower = new TvPower(castConfig.tvPairingsFile);
    readonly settings = new CastDeviceSettings(castConfig.deviceSettingsFile);
    private tvPowerLoaded?: Promise<void>;

    constructor(
        private readonly wsManager: VideoServerWebSocketManager,
        private readonly clipOf: (contentId: string) => string | undefined
    ) {}

    stop() {
        this.watchers.forEach((watcher) => watcher.stop());
        this.watchers.clear();
    }

    /** Starts watching the device, or again after it came back at another address. */
    async watch(device: FoundDevice) {
        this.watchers.get(device.id)?.stop();
        this.tvPowerLoaded ??= Promise.all([this.tvPower.load(), this.settings.load()]).then(() => undefined);
        await this.tvPowerLoaded;
        const watcher = new ChromecastWatcher(device, this.clipOf, () => this.publish(), this.tvPower);
        this.watchers.set(device.id, watcher);
        watcher.start();
        this.publish();
    }

    unwatch(deviceId: string) {
        const watcher = this.watchers.get(deviceId);
        if (watcher) {
            watcher.stop();
            this.watchers.delete(deviceId);
            this.publish();
        }
    }

    getState(): ChromecastsState {
        const devices = [...this.watchers.values()].map((watcher) => ({
            ...watcher.snapshot,
            stereoOnly: this.settings.stereoOnly(watcher.device.id),
        }));
        return { devices: devices.sort((a, b) => a.name.localeCompare(b.name)) };
    }

    subscribe(socket: WebSocket): ChromecastsState {
        this.wsManager.joinTopic(socket, CHROMECASTS_TOPIC);
        return this.getState();
    }

    play(deviceId: string): ChromecastsState {
        return this.command(deviceId, (watcher) => watcher.play());
    }

    pause(deviceId: string): ChromecastsState {
        return this.command(deviceId, (watcher) => watcher.pause());
    }

    seek(deviceId: string, positionSec: number): ChromecastsState {
        return this.command(deviceId, (watcher) => watcher.seek(positionSec));
    }

    /** Stops the app on the device, which ends a cast that this server does not know too. */
    stopCasting(deviceId: string): ChromecastsState {
        return this.command(deviceId, (watcher) => {
            if (!watcher.stopApp()) {
                throw new Error("Nothing runs on the Chromecast");
            }
        });
    }

    async reboot(deviceId: string): Promise<ChromecastsState> {
        const watcher = this.watcher(deviceId);
        try {
            await watcher.reboot();
        } catch (error) {
            const status = axios.isAxiosError(error) ? error.response?.status : undefined;
            AppLogger.warn(undefined, {
                message: `[Cast] "${watcher.device.name}" (${watcher.device.model}) refused the restart${status ? `: HTTP ${status}` : ""}`,
                error,
            });
            throw new AppErrorV2({
                code: ErrorCodes.UNREACHABLE,
                message: "The Chromecast did not accept the restart",
                originalError: error as Error,
            });
        }
        AppLogger.info(undefined, { message: `[Cast] Restarting "${watcher.device.name}"` });
        return this.getState();
    }

    /** Makes the TV show a PIN. */
    async startTvPairing(deviceId: string): Promise<ChromecastsState> {
        const watcher = this.watcher(deviceId);
        await this.tvPowerAction(watcher, "start the pairing", () => this.tvPower.start(deviceId, watcher.device.host));
        return this.getState();
    }

    async confirmTvPairing(deviceId: string, pin: string): Promise<ChromecastsState> {
        const watcher = this.watcher(deviceId);
        await this.tvPowerAction(watcher, "pair", () => this.tvPower.confirm(deviceId, watcher.device.host, pin));
        AppLogger.info(undefined, { message: `[Cast] Paired power control of "${watcher.device.name}"` });
        await watcher.refreshPower();
        return this.getState();
    }

    async forgetTvPairing(deviceId: string): Promise<ChromecastsState> {
        const watcher = this.watcher(deviceId);
        await this.tvPower.forget(deviceId);
        AppLogger.info(undefined, { message: `[Cast] Forgot the power control pairing of "${watcher.device.name}"` });
        await watcher.refreshPower();
        return this.getState();
    }

    async setStereoOnly(deviceId: string, stereoOnly: boolean): Promise<ChromecastsState> {
        const watcher = this.watcher(deviceId);
        await this.settings.setStereoOnly(deviceId, stereoOnly);
        AppLogger.info(undefined, { message: `[Cast] "${watcher.device.name}" ${stereoOnly ? "plays stereo only" : "plays surround again"}` });
        this.publish();
        return this.getState();
    }

    /** True when the device reports standby now, so a cast that starts wakes it. */
    isStandBy(deviceId: string): boolean {
        return this.watchers.get(deviceId)?.isStandBy === true;
    }

    /** The app in front of a paired TV. */
    async currentActivity(deviceId: string): Promise<string | undefined> {
        return this.watchers.get(deviceId)?.currentActivity();
    }

    /** Switches a paired TV to standby when no other app was started on it than the `known` ones. False when it was left as it was. */
    async standByIfIdle(deviceId: string, known: ReadonlySet<string>): Promise<boolean> {
        const watcher = this.watchers.get(deviceId);
        return watcher ? watcher.standByIfIdle(known) : false;
    }

    async setTvPower(deviceId: string, state: "On" | "Standby"): Promise<ChromecastsState> {
        const watcher = this.watcher(deviceId);
        await this.tvPowerAction(watcher, state === "On" ? "switch on" : "switch off", () => watcher.setPower(state));
        AppLogger.info(undefined, {
            message: `[Cast] Power control: "${watcher.device.name}" ${state === "On" ? "switched on" : "switched off"}`,
        });
        return this.getState();
    }

    private async tvPowerAction(watcher: ChromecastWatcher, what: string, run: () => Promise<void>) {
        try {
            await run();
        } catch (error) {
            AppLogger.warn(undefined, { message: `[Cast] "${watcher.device.name}" did not ${what}`, error });
            throw new AppErrorV2({
                code: ErrorCodes.UNREACHABLE,
                params: { resource: "TV" },
                message: `The TV did not ${what}. ${(error as Error).message}`,
                originalError: error as Error,
            });
        }
    }

    private watcher(deviceId: string): ChromecastWatcher {
        const watcher = this.watchers.get(deviceId);
        if (!watcher) {
            throw new AppErrorV2({code: ErrorCodes.NOT_FOUND, message: "There is no such Chromecast on the network", params: { resource: "Chromecast" } });
        }
        return watcher;
    }

    private command(deviceId: string, run: (watcher: ChromecastWatcher) => void): ChromecastsState {
        const watcher = this.watcher(deviceId);
        if (!watcher.snapshot.reachable) {
            throw new AppErrorV2({code: ErrorCodes.UNREACHABLE,
                message: "The Chromecast cannot be reached",
                params: { resource: "Chromecast" },
            });
        }
        try {
            run(watcher);
        } catch (error) {
            throw new AppErrorV2({
                code: ErrorCodes.UNREACHABLE,
                params: { resource: "Chromecast" },
                message: (error as Error).message,
                originalError: error as Error,
            });
        }
        return this.getState();
    }

    /** Pushes the state when it differs from the last push. */
    private publish() {
        const state = this.getState();
        const json = JSON.stringify({
            devices: state.devices.map(({ playback, ...rest }) => ({
                ...rest,
                // While it plays the UI moves the position on by itself; a paused position only changes by a seek.
                playback: playback && { ...playback, updatedAt: 0, positionSec: playback.state === "PAUSED" ? playback.positionSec : 0 },
            })),
        });
        // The time and the position of a reading alone are not a change worth a push.
        if (json === this.last) {
            return;
        }
        this.last = json;
        this.wsManager.broadcastToTopic(CHROMECASTS_TOPIC, { action: "chromecasts_state", success: true, payload: state });
    }
}
