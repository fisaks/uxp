import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { AgentUpdate } from "@vid/common";
import { createHash } from "crypto";
import { createReadStream, readFileSync, statSync } from "fs";
import { readFile, stat } from "fs/promises";
import path from "path";
import { agentConfig } from "./agent.config";

const PROGRAM = "disc-rip-agent.exe";
const INSTALLER = "setup-vid-disc-agent.exe";
const VERSION_FILE = "disc-rip-agent.version";

const noBuild = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no build of the agent to update to", params: { resource: "agent-build" } });

const sha256 = (file: string) =>
    new Promise<string>((resolve, reject) => {
        const hash = createHash("sha256");
        createReadStream(file)
            .on("data", (chunk) => hash.update(chunk))
            .on("end", () => resolve(hash.digest("hex")))
            .on("error", reject);
    });

/** The hash of the program file is worked out once per file: it is read again only when the file changes. */
let cached: { key: string; update: AgentUpdate } | undefined;

/** The build in the build folder: its version, size and hash. Throws NOT_FOUND when the folder has none. */
export const currentAgentBuild = async (): Promise<AgentUpdate> => {
    const folder = agentConfig.buildFolder;
    if (!folder) {
        throw noBuild();
    }
    try {
        const file = path.join(folder, PROGRAM);
        const [info, version] = await Promise.all([stat(file), readFile(path.join(folder, VERSION_FILE), "utf8")]);
        const key = `${info.size}:${info.mtimeMs}:${version}`;
        if (cached?.key !== key) {
            cached = { key, update: { version: version.trim(), sha256: await sha256(file), sizeBytes: info.size } };
        }
        return cached.update;
    } catch {
        throw noBuild();
    }
};

/** The program file of the current build, for the stream of the download. */
export const agentBuildFile = async () => {
    await currentAgentBuild();
    return createReadStream(path.join(agentConfig.buildFolder as string, PROGRAM));
};

/** The installer from the same build folder, for the download in the UI. */
export const agentInstallerFile = async () => {
    const file = path.join(agentConfig.buildFolder ?? "", INSTALLER);
    try {
        await stat(file);
    } catch {
        throw noBuild();
    }
    return { name: INSTALLER, stream: createReadStream(file) };
};

let latest: { mtimeMs: number; version: string | undefined } | undefined;

/**
 * The version of the current build, for the agent card; undefined without a build. Cheap enough for every push of the state: the small
 * version file is read again only when it changes.
 */
export const latestAgentVersion = (): string | undefined => {
    const folder = agentConfig.buildFolder;
    if (!folder) {
        return undefined;
    }
    try {
        const file = path.join(folder, VERSION_FILE);
        const { mtimeMs } = statSync(file);
        if (latest?.mtimeMs !== mtimeMs) {
            latest = { mtimeMs, version: readFileSync(file, "utf8").trim() || undefined };
        }
        return latest.version;
    } catch {
        return undefined;
    }
};
