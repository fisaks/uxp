import { AppLogger, runBackgroundTask } from "@uxp/bff-common";
import { EventEmitter } from "events";
import { BlueprintFileUtil } from "../util/blueprint-file.util";
import { ruleRuntimeProcessService } from "./rule-runtime-process.service";

const { AppDataSource } = require("../db/typeorm.config");

type BlueprintRuntimeSupervisorEventMap = {
    ruleRuntimeStarting: [];
    ruleRuntimeReady: [];
    ruleRuntimeRestarting: [restartAttempts: number];
    ruleRuntimeStopped: [];
    ruleRuntimeFailed: [error: unknown];
};
type RuntimeState = "stopped" | "starting" | "running" | "retrying";

class BlueprintRuntimeSupervisorService extends EventEmitter<BlueprintRuntimeSupervisorEventMap> {
    private runId = 0;
    private state: RuntimeState = "stopped";
    private restartAttempts = 0;
    private retryTimer: NodeJS.Timeout | null = null;
    private readonly restartBaseDelayMs = 500;
    private readonly restartMaxDelayMs = 300000;

    private getRestartDelayMs() {
        // Exponential backoff with cap delay doubles with each consecutive restart attempt starting from 0.5s to max 5 min
        const delay = this.restartBaseDelayMs * Math.pow(2, this.restartAttempts);
        return Math.min(delay, this.restartMaxDelayMs);
    }

    private attachRestartHandler(forRunId: number) {
        ruleRuntimeProcessService.once("exit", () => {
            if (this.runId !== forRunId) return;
            this.state = "retrying";
            this.scheduleRetry(forRunId, "Rule runtime exited unexpectedly");
        });
    }

    /** Retries forever (delay capped at 5 min) until it succeeds or stop()/start() bumps runId. */
    private scheduleRetry(forRunId: number, reason: string) {
        const delay = this.getRestartDelayMs();
        this.restartAttempts++;
        this.emit("ruleRuntimeRestarting", this.restartAttempts);
        AppLogger.warn({
            message: `[BlueprintRuntimeSupervisorService] ${reason}, restarting in ${delay} ms (attempt ${this.restartAttempts})`,
        });
        this.retryTimer = setTimeout(async () => {
            this.retryTimer = null;
            if (this.runId !== forRunId) return;
            try {
                await ruleRuntimeProcessService.startRuleRuntime(BlueprintFileUtil.ActiveBlueprintFolder);
            } catch (error) {
                if (this.runId !== forRunId) return; // stopped while starting
                AppLogger.error({
                    message: `[BlueprintRuntimeSupervisorService] Failed to restart rule runtime:`,
                    error,
                });
                this.emit("ruleRuntimeFailed", error);
                this.scheduleRetry(forRunId, "Rule runtime restart failed");
                return;
            }
            if (this.runId !== forRunId) return;
            // Attached only after a successful start: a process dying before ready fails the start itself,
            // so the exit event must not schedule a second retry.
            this.attachRestartHandler(forRunId);
            this.restartAttempts = 0;
            this.state = "running";
            this.emit("ruleRuntimeReady");
        }, delay);
    }

    /**
     * Starts the runtime. A failed start always throws to the caller. With retryOnFailure the supervisor
     * then keeps retrying in the background (startup path), otherwise it ends up stopped (activation/upload).
     */
    async start(opts: { retryOnFailure?: boolean } = {}) {
        if (this.state !== "stopped") return;
        this.state = "starting";
        this.runId++;
        const forRunId = this.runId;
        this.restartAttempts = 0;
        this.emit("ruleRuntimeStarting");
        try {
            await ruleRuntimeProcessService.startRuleRuntime(BlueprintFileUtil.ActiveBlueprintFolder);
        } catch (error) {
            this.emit("ruleRuntimeFailed", error);
            if (opts.retryOnFailure && this.runId === forRunId && this.state === "starting") {
                this.state = "retrying";
                this.scheduleRetry(forRunId, "Rule runtime failed to start");
            } else if (this.runId === forRunId) {
                this.state = "stopped";
            }
            throw error;
        }
        this.attachRestartHandler(forRunId);
        this.state = "running";
        this.emit("ruleRuntimeReady");
    }

    async stop() {
        if (this.state === "stopped") return;
        this.runId++;
        this.restartAttempts = 0;
        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
        await ruleRuntimeProcessService.stopRuleRuntime();
        this.state = "stopped";
        this.emit("ruleRuntimeStopped");
    }

    isRunning() {
        return this.state === "running";
    }
}

export const blueprintRuntimeSupervisorService = new BlueprintRuntimeSupervisorService();
