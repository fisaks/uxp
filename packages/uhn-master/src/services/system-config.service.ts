import { UhnLogLevel, UhnRuntimeMode } from "@uhn/common";
import { AppErrorV2, AppLogger } from "@uxp/bff-common";
import EventEmitter from "events";
import { SystemConfigEntity } from "../db/entities/SystemConfigEntity";
import { SystemConfigRepository } from "../repositories/system-config.repository";
import { scheduleTimerService } from "./schedule-timer.service";

type SystemConfigEventMap = {
    configChanged: [update: SystemConfigUpdate];
};
type SystemConfigUpdate = {
    runtimeMode: UhnRuntimeMode;
    logLevel: UhnLogLevel;
    debugPort: number;
};

export class SystemConfigService extends EventEmitter<SystemConfigEventMap> {
    private config?: SystemConfigEntity | null;

    constructor() {
        super();
    }
    async ensureExists(): Promise<void> {
        this.config = await SystemConfigRepository.findSystemConfig()

        if (!this.config) {
            this.config = await SystemConfigRepository.save(new SystemConfigEntity({
                runtimeMode: "normal",
                logLevel: "info",
            }));

            AppLogger.info({
                message: "Created default system config",
                object: {
                    runtimeMode: "normal",
                    logLevel: "info",
                },
            });
        }
        AppLogger.setLogLevel(this.config.logLevel);
        await this.applyLocationFromEnv();
        this.syncLocationToScheduleService(this.config);
        this.emit("configChanged", { runtimeMode: this.config.runtimeMode, logLevel: this.config.logLevel, debugPort: this.config.debugPort });
    }

    isInitialized(): boolean {
        return this.config != null;
    }

    getConfig(): SystemConfigEntity {

        if (!this.config) {
            throw new AppErrorV2({code: "INTERNAL_SERVER_ERROR", message: "System config not initialized" });
        }

        return this.config;
    }

    async setRuntimeMode(
        runtimeMode: UhnRuntimeMode
    ): Promise<SystemConfigEntity> {
        const config = this.getConfig();

        if (config.runtimeMode === runtimeMode) {
            return config; // no-op
        }

        config.runtimeMode = runtimeMode;
        this.config = await SystemConfigRepository.save(config);

        AppLogger.info({
            message: "Runtime mode updated",
            object: { runtimeMode },
        });
        this.emit("configChanged", { runtimeMode, logLevel: config.logLevel, debugPort: config.debugPort });

        return this.getConfig();
    }

    async setDebugPort(
        debugPort: number
    ): Promise<SystemConfigEntity> {
        if (debugPort < 9240 || debugPort > 9250) {
            throw new AppErrorV2({code: "VALIDATION", message: `Debug port must be in range 9240-9250 (got ${debugPort})` });
        }
        const config = this.getConfig();

        if (config.debugPort === debugPort) {
            return config; // no-op
        }

        config.debugPort = debugPort;
        this.config = await SystemConfigRepository.save(config);

        AppLogger.info({
            message: "Debug port updated",
            object: { debugPort },
        });
        this.emit("configChanged", { runtimeMode: config.runtimeMode, logLevel: config.logLevel, debugPort });

        return this.getConfig();
    }

    async setLogLevel(
        logLevel: UhnLogLevel
    ): Promise<SystemConfigEntity> {
        const config = this.getConfig();

        if (config.logLevel === logLevel) {
            return config; // no-op
        }

        config.logLevel = logLevel;
        this.config = await SystemConfigRepository.save(config);

        AppLogger.info({
            message: "Log level updated",
            object: { logLevel },
        });
        AppLogger.setLogLevel(logLevel);
        this.emit("configChanged", { runtimeMode: config.runtimeMode, logLevel, debugPort: config.debugPort });

        return this.getConfig();
    }
    async setLocation(
        latitude: number | null,
        longitude: number | null
    ): Promise<SystemConfigEntity> {
        const config = this.getConfig();

        config.latitude = latitude;
        config.longitude = longitude;
        this.config = await SystemConfigRepository.save(config);

        AppLogger.info({
            message: "Location updated",
            object: { latitude, longitude },
        });
        this.syncLocationToScheduleService(this.config);

        return this.getConfig();
    }

    /** The deployment decides the location: UHN_LATITUDE/UHN_LONGITUDE (decimal degrees) override the stored value */
    private async applyLocationFromEnv(): Promise<void> {
        const latitude = parseFloat(process.env.UHN_LATITUDE ?? "");
        const longitude = parseFloat(process.env.UHN_LONGITUDE ?? "");
        if (Number.isNaN(latitude) || Number.isNaN(longitude)) return;

        const config = this.getConfig();
        if (Number(config.latitude) === latitude && Number(config.longitude) === longitude) return;

        config.latitude = latitude;
        config.longitude = longitude;
        this.config = await SystemConfigRepository.save(config);
        AppLogger.info({ message: "Location set from environment", object: { latitude, longitude } });
    }

    private syncLocationToScheduleService(config: SystemConfigEntity) {
        if (config.latitude != null && config.longitude != null) {
            scheduleTimerService.setLocation({
                latitude: Number(config.latitude),
                longitude: Number(config.longitude),
            });
        } else {
            scheduleTimerService.setLocation(undefined);
        }
    }
}

export const systemConfigService = new SystemConfigService();