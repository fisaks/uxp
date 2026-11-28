import { AppLogger, SerializedJsonWriter } from "@uxp/bff-common";
import { AgentStatus, SeriesProgress } from "@vid/common";
import { readFile } from "fs/promises";

export type AgentRecord = {
    id: string;
    name: string;
    /** SPKI DER, base64. */
    publicKey: string;
    fingerprint: string;
    status: AgentStatus;
    version: string;
    createdAt: number;
    lastSeen: number;
    seriesProgress?: SeriesProgress;
};

type AgentsFile = { agents: AgentRecord[] };

const SAVE_DELAY_MS = 500;

/**
 * The agents, in a JSON file. A file that exists and cannot be read is left alone: nothing is saved over it, and without a file
 * path there is nowhere to save.
 */
export class AgentStore {
    private agents: AgentRecord[] = [];
    private readable = true;
    private timer?: NodeJS.Timeout;
    private readonly writer?: SerializedJsonWriter;

    constructor(private readonly file?: string) {
        if (file) {
            this.writer = new SerializedJsonWriter(file, (error) =>
                AppLogger.warn(undefined, { message: "Could not save the agents", error })
            );
        }
    }

    async load(): Promise<void> {
        if (!this.file) {
            return;
        }
        let text: string;
        try {
            text = await readFile(this.file, "utf8");
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                this.readable = false;
                AppLogger.warn(undefined, { message: "Could not read the agents, changes are not saved", error });
            }
            return;
        }
        try {
            this.agents = (JSON.parse(text) as AgentsFile).agents ?? [];
        } catch (error) {
            this.readable = false;
            AppLogger.warn(undefined, { message: "The agents are not valid JSON, changes are not saved", error });
        }
    }

    all(): AgentRecord[] {
        return this.agents;
    }

    get(id: string): AgentRecord | undefined {
        return this.agents.find((agent) => agent.id === id);
    }

    add(agent: AgentRecord) {
        this.agents.push(agent);
        this.scheduleSave();
    }

    /** Applies the change to the agent, which must be in the store. */
    update(agent: AgentRecord, change: Partial<AgentRecord>) {
        Object.assign(agent, change);
        this.scheduleSave();
    }

    remove(id: string) {
        this.agents = this.agents.filter((agent) => agent.id !== id);
        this.scheduleSave();
    }

    private scheduleSave() {
        if (!this.readable) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
    }

    /** Saves at once what has not been saved yet. */
    async flush(): Promise<void> {
        if (!this.timer || !this.writer) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = undefined;
        await this.writer.write({ agents: this.agents } satisfies AgentsFile);
    }
}
