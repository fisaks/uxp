//services/rule-runtime-process.service.ts

import { FireAndForgetCmdKey, isRuleRuntimeEventObject, RuleRuntimeActionMessage, RuleRuntimeCommand, RuleRuntimeCommandMap, RuleRuntimeLocationsLoadedMessage, RuleRuntimeLogicalResourceStateChangedMessage, RuleRuntimeLogMessage, RuleRuntimeResourcesLoadedMessage, RuleRuntimeRulesLoadedMessage, RuleRuntimeSchedulesLoadedMessage, RuleRuntimeScenesLoadedMessage, RuleRuntimeViewsLoadedMessage } from "@uhn/common";
import { AppErrorV2, AppLogger, fileExists, pathExists, readFile, removeFile, writeFile } from "@uxp/bff-common";
import { assertNever } from "@uxp/common";
import { ChildProcess, spawn, SpawnOptions } from "child_process";
import { EventEmitter } from "events";
import { promises as fsPromises } from "fs";
import path from "path";
import env, { getEnvVar } from "../env";
import { systemConfigService } from "./system-config.service";

type SandboxLimits = {
    memoryBytes: number;
    maxPids: number;
};

type SandboxConfig = {
    command: string;
    args: string[];
    cwd?: string;
    env?: string[];
    limits: SandboxLimits;
    cgroupName: string;
    network: "none" | "lo" | "debug-attach" | "full";
    debugListen?: string;
};

type RuleRuntimeProcessEventMap = {
    onActionEvent: [response: RuleRuntimeActionMessage];
    onLogicalResourceStateChanged: [response: RuleRuntimeLogicalResourceStateChangedMessage];
    onRulesLoaded: [response: RuleRuntimeRulesLoadedMessage];
    onResourcesLoaded: [response: RuleRuntimeResourcesLoadedMessage];
    onViewsLoaded: [response: RuleRuntimeViewsLoadedMessage];
    onLocationsLoaded: [response: RuleRuntimeLocationsLoadedMessage];
    onScenesLoaded: [response: RuleRuntimeScenesLoadedMessage];
    onSchedulesLoaded: [response: RuleRuntimeSchedulesLoadedMessage];
    exit: [code: number | null, signal: NodeJS.Signals | null];
};

const PID_FILE = `${env.UHN_WORKSPACE_PATH}/rule-runtime.pid`;

function getRuleRuntimePkgRoot() {
    const pkgJsonPath = require.resolve("@uhn/rule-runtime/package.json");
    return path.dirname(pkgJsonPath);
}

/**
 * The start time of a process, in clock ticks since boot (field 22 of /proc/<pid>/stat).
 * Together with the PID it identifies a process: a PID number is reused, for example after a container restart,
 * which resets the PID counter while the pid file survives on the workspace volume.
 * Undefined where /proc is not available.
 */
async function getProcessStartTime(pid: number): Promise<string | undefined> {
    try {
        const stat = await readFile(`/proc/${pid}/stat`, "utf8");
        // The command name in field 2 may contain spaces and parentheses, so count the fields after the last ")".
        return stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];
    } catch {
        return undefined;
    }
}

async function writePidFile(pid: number) {
    const startTime = await getProcessStartTime(pid);
    await writeFile(PID_FILE, startTime ? `${pid}:${startTime}` : pid.toString());
}

async function removePidFile() {
    await removeFile(PID_FILE);
}

async function waitForKill(pid: number) {
    for (let i = 0; i < 10; i++) {
        try {
            process.kill(pid, 0);
            await new Promise(r => setTimeout(r, 100));
        } catch {
            break; // dead
        }
    }
}

function isProcessAlive(pid?: number): boolean {
    if (!pid) return false;
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

const SANDBOX_CGROUP_NAME = "master";

// The sandbox may run as another uid, then kill(2) by pid is denied. uhn-sandbox-setup chowns
// cgroup.kill to our uid, so SIGKILL for the whole runtime goes through the cgroup.
async function killSandboxCgroup() {
    try {
        await fsPromises.writeFile(`/sys/fs/cgroup/uhn-runtime-${SANDBOX_CGROUP_NAME}/cgroup.kill`, "1");
    } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
            AppLogger.warn({ message: `[RuleRuntimeProcessService] Failed to kill sandbox cgroup: ${e}` });
        }
    }
}

async function killOldRuleRuntime() {
    // Also covers a sandbox left behind after its launcher died (pid file already stale).
    await killSandboxCgroup();
    if (await pathExists(PID_FILE)) {
        const [pidText, recordedStartTime] = (await readFile(PID_FILE, "utf8")).trim().split(":");
        const pid = parseInt(pidText);
        const startTime = await getProcessStartTime(pid);
        // Only a process that is still the one we started is an orphan. A PID reused by an unrelated process,
        // or a pid file without a start time from before this check existed, is left alone.
        const isOrphan = isProcessAlive(pid) && (startTime === undefined || startTime === recordedStartTime);
        if (!isOrphan) {
            await removePidFile();
            return;
        }
        try {
            process.kill(pid, "SIGTERM");
        } catch {
            // Already dead, ignore
        }
        await waitForKill(pid);
        if (!isProcessAlive(pid)) {
            await removePidFile();
            return;
        }
        try {
            process.kill(pid, "SIGKILL");
        } catch {
            // Already dead, ignore
        }
        await waitForKill(pid);
        if (isProcessAlive(pid)) {
            AppLogger.warn({ message: `[RuleRuntimeProcessService] Process still alive after SIGKILL PID ${pid} ` });
        } else {
            AppLogger.info({ message: `[RuleRuntimeProcessService] Killed orphan rule runtime PID ${pid}` });
        }
        await removePidFile();
    }
}

function waitForExit(proc: ChildProcess, waitMs: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
        const onExit = () => {
            cleanup();
            resolve(true);
        };

        const timer = setTimeout(() => {
            cleanup();
            resolve(false);
        }, waitMs);

        const cleanup = () => {
            clearTimeout(timer);
            proc.removeListener("exit", onExit);
        };

        proc.once("exit", onExit);
    });
}

async function killChildProcess(
    proc: ChildProcess | null | undefined,
    timeoutMs = 5000,
    label = "child process"
): Promise<void> {
    if (!proc?.pid) return;

    const pid = proc.pid;

    // Already dead
    if (!isProcessAlive(pid)) return;


    const oneThird = Math.max(1, Math.floor(timeoutMs / 3));
    const twoThird = oneThird * 2;

    try {
        proc.kill("SIGTERM");
    } catch {
        // Permission issues / already gone
        return;
    }

    const exitedAfterTerm = await waitForExit(proc, twoThird);
    if (exitedAfterTerm || !isProcessAlive(pid)) return;

    AppLogger.warn({
        message: `[killChildProcess] ${label} PID ${pid} did not exit after SIGTERM, sending SIGKILL`,
    });

    try {
        proc.kill("SIGKILL");
    } catch {
        return;
    }

    const exitedAfterKill = await waitForExit(proc, oneThird);
    if (!exitedAfterKill && isProcessAlive(pid)) {
        throw new Error(`${label} PID ${pid} did not exit after SIGKILL`);
    }
}

class RuleRuntimeProcessService extends EventEmitter<RuleRuntimeProcessEventMap> {
    private process: ChildProcess | null = null;
    private buffer = "";
    private readyPromise: Promise<void> | null = null;
    private readyResolve: (() => void) | null = null;
    private readyReject: ((reason: unknown) => void) | null = null;
    private ready = false;

    async startRuleRuntime(blueprintFolder: string, readyTimeoutMs = 20000) {
        await this.stopRuleRuntime();
        await killOldRuleRuntime();
        this.buffer = "";
        this.ready = false;
        this.readyPromise = new Promise<void>((resolve, reject) => {

            const t = setTimeout(async () => {
                if (!this.ready) {
                    this.readyResolve = null;
                    await killChildProcess(this.process, 5000, "Rule runtime process");

                    this.readyReject = null;
                    reject(`Rule runtime process ready timeout PID: ${this.process?.pid} is most likely stuck`);
                }
            }, readyTimeoutMs);
            this.readyResolve = () => {
                if (this.ready) return;
                this.ready = true;
                clearTimeout(t);
                resolve();
            };
            // Process exited before it reported ready: fail now instead of waiting for the timeout.
            this.readyReject = (reason) => {
                clearTimeout(t);
                reject(reason);
            };
        });

        // The reject can fire before the await below is reached; the await still throws it.
        this.readyPromise.catch(() => { });

        const { cmd, args, opts, ...rest } = await this.getRuleRuntimeLaunchConfig(blueprintFolder);

        this.process = spawn(cmd, args, opts);
        // Before any await: a process that dies at once must still hit the exit listener.
        this.setupListeners();
        await writePidFile(this.process.pid!);
        if ("sandboxPayload" in rest) {
            this.process.stdin!.write(
                JSON.stringify(rest.sandboxPayload) + "\n"
            );
        }

        AppLogger.info({ message: `[RuleRuntimeProcessService] Rule runtime process started with PID ${this.process.pid}` });
        await this.readyPromise;
    }

    private async getRuleRuntimeLaunchConfig(blueprintFolder: string) {
        const sandboxCmd = path.join(env.UHN_SANDBOX_PATH ?? "/usr/lib/uhn", "uhn-sandbox-launch");
        const useSandbox = !!sandboxCmd && await fileExists(sandboxCmd);

        const raw = await this.getRawRuleRuntimeLaunchConfig(blueprintFolder, useSandbox);

        if (!useSandbox) {
            return raw;
        }

        const hostUhnRuntimePath = getRuleRuntimePkgRoot();
        const hostUhnRoot = process.env.UHN_RUNTIME_PATH ?? path.resolve(hostUhnRuntimePath, "../..");
        const runtimeRelPath = path.relative(hostUhnRoot, hostUhnRuntimePath);
        const sandboxRuntimePath = `/uhn-runtime/${runtimeRelPath}`;

        return this.wrapWithSandbox(sandboxCmd, sandboxRuntimePath, raw);
    }

    private wrapWithSandbox(sandboxCmd: string, sandboxRuntimePath: string, raw: {
        cmd: string;
        args: string[];
        opts: SpawnOptions;
        mode: "dev" | "prod" | "debug"

    }) {

        const nodePath = getEnvVar("UHN_NODE_PATH", "/opt/node/bin");
        return {
            cmd: sandboxCmd,
            args: ["run", "--config", "-"],
            opts: {
                ...raw.opts,
                stdio: ["pipe", "pipe", "pipe"],
                env: {
                    ...(raw.opts.env ?? {}),
                    "UHN_RUNTIME_PATH": raw.opts.env?.["UHN_RUNTIME_PATH"] ?? process.env.UHN_RUNTIME_PATH ?? "/app",
                    "UHN_WORKSPACE_PATH": env.UHN_WORKSPACE_PATH ?? "/uhn-workspace",
                    "UHN_SANDBOX_PATH": env.UHN_SANDBOX_PATH ?? "/usr/lib/uhn",
                    "UHN_NODE_PATH": nodePath,
                }

            } satisfies SpawnOptions,
            mode: raw.mode,
            sandboxPayload: {
                command: raw.cmd,
                args: raw.args,
                cwd: sandboxRuntimePath,
                // COREPACK_HOME: sandbox has HOME=/tmp and loopback-only networking,
                // so corepack can't find its cache or fetch from npm. We point it
                // to a pre-populated cache inside the Node installation (/uhn-node
                // maps to the nvm Node directory on the host). After upgrading pnpm:
                //   cp -r ~/.cache/node/corepack ~/.nvm/versions/node/v22.11.0/.corepack-cache
                env: [
                    `PATH=/uhn-node/bin:/usr/bin:/bin`,
                    'HOME=/tmp',
                    `TZ=${env.TZ ?? "UTC"}`,
                    'COREPACK_HOME=/uhn-node/.corepack-cache',
                ],
                limits: {
                    memoryBytes: parseInt(process.env.UHN_SANDBOX_MEMORY_MB || "1024", 10) * 1024 * 1024,
                    maxPids: 254
                },
                cgroupName: SANDBOX_CGROUP_NAME,
                network: raw.mode === "debug" ? "debug-attach" : "lo",
                debugListen: raw.mode === "debug" ? `0.0.0.0:${systemConfigService.getConfig().debugPort}` : undefined
            } satisfies SandboxConfig,
        };
    }

    private async getRawRuleRuntimeLaunchConfig(blueprintFolder: string, useSandbox: boolean): Promise<{
        cmd: string;
        args: string[];
        opts: SpawnOptions;
        mode: "dev" | "prod" | "debug";

    }> {
        const hostUhnRuntimePath = getRuleRuntimePkgRoot();
        const hostUhnRoot = process.env.UHN_RUNTIME_PATH ?? path.resolve(hostUhnRuntimePath, "../..");
        const runtimeRelPath = path.relative(hostUhnRoot, hostUhnRuntimePath);
        const uhnRuntimePath = useSandbox ? `/uhn-runtime/${runtimeRelPath}` : hostUhnRuntimePath;

        const blueprintFolderInUse = useSandbox ? "/uhn-workspace/blueprint/active" : blueprintFolder;
        const tsEntrypoint = path.join(hostUhnRuntimePath, "src", "rule-runtime.ts");
        const { runtimeMode, debugPort } = systemConfigService.getConfig();
        const isDev = await fileExists(tsEntrypoint)
        const isDebug = runtimeMode === "debug"

        if (isDebug && isDev) {
            return {
                cmd: "pnpm",
                args: [
                    "tsx",
                    "--tsconfig",
                    `${uhnRuntimePath}/tsconfig.json`,
                    `--inspect=127.0.0.1:${debugPort}`,
                    `${uhnRuntimePath}/src/rule-runtime.ts`,
                    blueprintFolderInUse,
                    "master"
                ],
                opts: {
                    cwd: hostUhnRuntimePath,
                    env: {
                        ...(!useSandbox ? process.env : {}),
                        "UHN_RUNTIME_PATH": hostUhnRoot,

                    }
                },
                mode: "debug",

            };

        }
        else if (isDebug) {
            // Production debug: no tsx available, use node --inspect on compiled JS
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const pkg = require(path.join(hostUhnRuntimePath, "package.json"));
            return {
                cmd: "node",
                args: [
                    `--inspect=127.0.0.1:${debugPort}`,
                    `${uhnRuntimePath}/${pkg.main ?? "dist/rule-runtime.js"}`,
                    blueprintFolderInUse,
                    "master"
                ],
                opts: {
                    cwd: hostUhnRuntimePath,
                    env: {
                        ...(!useSandbox ? process.env : {}),
                        "UHN_RUNTIME_PATH": hostUhnRoot,
                    }
                },
                mode: "debug",
            };
        }
        else if (isDev) {
            return {
                cmd: "pnpm",
                args: [
                    "tsx",
                    "--tsconfig",
                    `${uhnRuntimePath}/tsconfig.json`,
                    `${uhnRuntimePath}/src/rule-runtime.ts`,
                    blueprintFolderInUse,
                    "master"
                ],
                opts: {
                    cwd: hostUhnRuntimePath, env: {
                        ...(!useSandbox ? process.env : {}),
                        "UHN_RUNTIME_PATH": hostUhnRoot,
                    }
                },
                mode: "dev"

            };
        } else {
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            const pkg = require(path.join(hostUhnRuntimePath, "package.json"));
            return {
                cmd: "node",
                args: [`${uhnRuntimePath}/${pkg.main ?? "dist/rule-runtime.js"}`, blueprintFolderInUse, "master"],
                opts: {
                    cwd: hostUhnRuntimePath, env: {
                        ...(!useSandbox ? process.env : {}),
                        "UHN_RUNTIME_PATH": hostUhnRoot,
                    }
                },
                mode: "prod",

            };
        }
    }

    private setupListeners() {
        if (!this.process) return;
        this.process.stdout?.setEncoding("utf8");
        this.process.stdout?.on("data", (chunk: string) => {
            this.buffer += chunk;
            let eol;
            while ((eol = this.buffer.indexOf("\n")) >= 0) {
                const line = this.buffer.slice(0, eol);
                this.buffer = this.buffer.slice(eol + 1);
                const trimmed = line.trimStart();
                if (!trimmed || !trimmed.startsWith("{")) {
                    AppLogger.info({ message: `[RuleRuntimeProcessService] ${line}` });
                    continue; // Ignore non-JSON
                }
                let resp: any;
                try {
                    resp = JSON.parse(line);
                } catch (err) {
                    AppLogger.error({ message: `[RuleRuntimeProcessService] Failed to parse JSON`, error: err });
                    continue;
                }

                if (isRuleRuntimeEventObject(resp)) {
                    switch (resp.cmd) {
                        case "ready":
                            if (!this.ready) {
                                this.readyResolve?.();
                            }
                            continue;
                        case "log":
                            this.handleLogEvent(resp);
                            continue;
                        case "actions":
                            this.emit("onActionEvent", resp);
                            continue;
                        case "resourceMissing":
                            AppLogger.warn(
                                { message: `[RuleRuntimeProcessService] Resource missing for rule ${resp.ruleId}: ${resp.resourceType} ${resp.resourceId} (${resp.reason})` });
                            continue;
                        case "rulesLoaded":
                            this.emit("onRulesLoaded", resp);
                            continue;
                        case "resourcesLoaded":
                            this.emit("onResourcesLoaded", resp);
                            continue;
                        case "viewsLoaded":
                            this.emit("onViewsLoaded", resp);
                            continue;
                        case "locationsLoaded":
                            this.emit("onLocationsLoaded", resp);
                            continue;
                        case "scenesLoaded":
                            this.emit("onScenesLoaded", resp);
                            continue;
                        case "schedulesLoaded":
                            this.emit("onSchedulesLoaded", resp);
                            continue;
                        case "logicalResourceStateChanged":
                            this.emit("onLogicalResourceStateChanged", resp);
                            continue;
                        default:
                            assertNever(resp);
                    }
                }
            }
        });
        this.process.stderr?.setEncoding("utf8");
        this.process.stderr?.on("data", (chunk: string) => {
            AppLogger.error({ message: `[RuleRuntimeProcessService][stderr] ${chunk}` });

        });
        this.process.on("exit", async (code, signal) => {
            AppLogger.info({ message: `[RuleRuntimeProcessService] Rule runtime process exited with code ${code} and signal ${signal}` });
            if (!this.ready) {
                this.readyReject?.(`Rule runtime process exited before ready (code ${code}, signal ${signal})`);
            }
            await this.onExit(false);
            this.emit("exit", code, signal);
        });
    }

    async stopRuleRuntime() {
        if (this.process) {
            this.process.removeAllListeners("exit");
            await killChildProcess(this.process, 5000, "Rule runtime process");
            await this.onExit(true);
        }
    }

    private async onExit(isStop: boolean) {
        this.ready = false;
        this.readyPromise = null;
        this.readyResolve = null;
        this.readyReject = null;
        this.process = null;
        await removePidFile();
    }

    sendEvent<K extends FireAndForgetCmdKey>(cmd: RuleRuntimeCommandMap[K]["request"]
    ): RuleRuntimeCommandMap[K]["response"] {
        if (!this.ready) {
            throw new AppErrorV2({
                code: "NOT_READY",
                message: "Rule runtime process is not ready",
            });
        }

        if (!this.process || !this.process.stdin?.writable) {
            throw new AppErrorV2({
                code: "INTERNAL_SERVER_ERROR",
                message: "Rule runtime process is not running",
            });
        }

        this.process.stdin.write(JSON.stringify({
            kind: "event",
            ...cmd
        } satisfies RuleRuntimeCommand) + "\n");
        return;
    }

    private handleLogEvent({ level, message, component, data }: RuleRuntimeLogMessage) {
        switch (level) {
            case "error":
                AppLogger.error({ message: `[rule-runtime] [${component}] ${message}`, object: { data } });
                break;
            case "warn":
                AppLogger.warn({ message: `[rule-runtime] [${component}] ${message}`, object: { data } });
                break;
            case "debug":
                AppLogger.debug({ message: `[rule-runtime] [${component}] ${message}`, object: { data } });
                break;
            case "trace":
                AppLogger.trace({ message: `[rule-runtime] [${component}] ${message}`, object: { data } });
                break;
            default:
                AppLogger.info({ message: `[rule-runtime] [${component}] ${message}`, object: { data } });
                break;
        }
    }

    canSendCommands(): boolean {
        return this.ready && this.process !== null && this.process.stdin?.writable === true;
    }
}
export const ruleRuntimeProcessService = new RuleRuntimeProcessService();
export type { RuleRuntimeProcessService };
