import { AppLogger, SerializedJsonWriter } from "@uxp/bff-common";
import { readFile } from "fs/promises";

/** The episodes of one season of a series that the plan of one disc will rip. */
export type EpisodeClaim = {
    agentId: string;
    drive: string;
    tmdbId: number;
    season: number;
    episodes: number[];
};

type ClaimsFile = { claims: EpisodeClaim[] };

const SAVE_DELAY_MS = 500;

/**
 * Which episodes are spoken for, VID-wide: an episode belongs to its series and season, not to a computer, so discs ripped on several
 * agents do not start at the same episode. A drive holds at most one claim. A file that exists and cannot be read is left alone.
 */
export class EpisodeClaims {
    private claims: EpisodeClaim[] = [];
    private readable = true;
    private timer?: NodeJS.Timeout;
    private readonly writer?: SerializedJsonWriter;

    constructor(private readonly file?: string) {
        if (file) {
            this.writer = new SerializedJsonWriter(file, (error) =>
                AppLogger.warn(undefined, { message: "Could not save the episode claims", error })
            );
        }
    }

    async load(): Promise<void> {
        if (!this.file) {
            return;
        }
        try {
            this.claims = (JSON.parse(await readFile(this.file, "utf8")) as ClaimsFile).claims ?? [];
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                this.readable = false;
                AppLogger.warn(undefined, { message: "Could not read the episode claims, changes are not saved", error });
            }
        }
    }

    /** The episodes of the season that the drives other than this one have claimed. */
    claimedByOthers(agentId: string, drive: string, tmdbId: number, season: number): Set<number> {
        return new Set(
            this.claims
                .filter((claim) => claim.tmdbId === tmdbId && claim.season === season && !(claim.agentId === agentId && claim.drive === drive))
                .flatMap((claim) => claim.episodes)
        );
    }

    /** Replaces what the drive has claimed. */
    claim(claim: EpisodeClaim) {
        this.claims = [...this.claims.filter((c) => !(c.agentId === claim.agentId && c.drive === claim.drive)), claim];
        this.scheduleSave();
    }

    /** Lets go of what the drive has claimed. */
    release(agentId: string, drive: string) {
        this.change((claim) => !(claim.agentId === agentId && claim.drive === drive));
    }

    /** Lets go of everything the agent has claimed. */
    releaseAgent(agentId: string) {
        this.change((claim) => claim.agentId !== agentId);
    }

    /** Saves at once what has not been saved yet. */
    async flush(): Promise<void> {
        if (!this.timer || !this.writer) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = undefined;
        await this.writer.write({ claims: this.claims } satisfies ClaimsFile);
    }

    private change(keep: (claim: EpisodeClaim) => boolean) {
        const kept = this.claims.filter(keep);
        if (kept.length !== this.claims.length) {
            this.claims = kept;
            this.scheduleSave();
        }
    }

    private scheduleSave() {
        if (!this.readable) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
    }
}
