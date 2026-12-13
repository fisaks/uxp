import { AppLogger } from "@uxp/bff-common";
import { systemConfigService } from "./system-config.service";
import { SystemCommandsService } from "./uhn-system.service";

const DEFAULT_MAX_MINUTES = 120;
const WARN_BEFORE_MINUTES = 10;

/**
 * Debug mode opens inspector ports, so it switches itself off after a time limit.
 * UHN_DEBUG_MAX_MINUTES sets the limit (default 120, 0 = never switch off).
 * The timer starts when debug mode turns on and is cleared when it turns off;
 * a restart while in debug mode starts a new full period.
 */
class DebugAutoOffService {
    private offTimer?: NodeJS.Timeout;
    private warnTimer?: NodeJS.Timeout;

    start() {
        systemConfigService.on("configChanged", update => this.onConfigChanged(update.runtimeMode));
    }

    private onConfigChanged(runtimeMode: string) {
        if (runtimeMode !== "debug") {
            this.clearTimers();
            return;
        }
        if (this.offTimer) return; // already counting, log level / port changes must not extend it

        const maxMinutes = this.getMaxMinutes();
        if (maxMinutes <= 0) return;

        AppLogger.warn({
            message: `Debug mode is on (inspector ports open), switching off automatically in ${maxMinutes} min`,
        });
        if (maxMinutes > WARN_BEFORE_MINUTES) {
            this.warnTimer = setTimeout(() => {
                AppLogger.warn({
                    message: `Debug mode switches off in ${WARN_BEFORE_MINUTES} min`,
                });
            }, (maxMinutes - WARN_BEFORE_MINUTES) * 60_000);
        }
        this.offTimer = setTimeout(() => this.switchOff(), maxMinutes * 60_000);
    }

    private switchOff() {
        this.clearTimers();
        AppLogger.warn({ message: "Debug mode time limit reached, switching to normal mode" });
        new SystemCommandsService().runCommand({
            command: "setRunMode",
            target: "master",
            payload: { runtimeMode: "normal" },
        });
    }

    private clearTimers() {
        clearTimeout(this.offTimer);
        clearTimeout(this.warnTimer);
        this.offTimer = undefined;
        this.warnTimer = undefined;
    }

    private getMaxMinutes(): number {
        const raw = process.env.UHN_DEBUG_MAX_MINUTES;
        if (raw === undefined || raw.trim() === "") return DEFAULT_MAX_MINUTES;
        const value = Number(raw);
        return Number.isFinite(value) ? value : DEFAULT_MAX_MINUTES;
    }
}

export const debugAutoOffService = new DebugAutoOffService();
