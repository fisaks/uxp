import { AppErrorV2, AppLogger, SerializedJsonWriter } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import {
    AgentConvertMessage,
    AgentConvertProgressMessage,
    AgentConvertResultMessage,
    AgentItem,
    AgentWorkMessage,
    AgentRipTitleSavedMessage,
    DiscPlan,
    MovieCategory,
    ProbeResult,
    RipItem,
    RipSpeed,
    RipItemState,
    RipJob,
    RippedTitle,
    canonicalLanguage,
    isTextSubtitleCodec,
    selectAudio,
    ClassifiedDisc,
} from "@vid/common";
import { randomBytes } from "crypto";
import fs from "fs";
import { readFile } from "fs/promises";
import path from "path";
import { invalidState, notReady, refuse } from "./agent-errors";
import { RipSpeedMeter } from "./rip-speed";
import { discSignature } from "./disc-signature";
import { checkPlan } from "./plan-disc";
import { planConversion } from "../movie/convert-plan";
import { episodeFile, filmFile } from "../movie/library-name";
import { TRASH_FOLDER } from "../movie/movie.config";

const SAVE_DELAY_MS = 500;
/** A file that Replace has moved out of the library is kept in the trash for 30 days (2 592 000 s, 2 592 000 000 ms). */
const TRASH_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** A job that is all done or canceled is kept this long for the user to see: 7 days (604 800 s, 604 800 000 ms). */
const FINISHED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** A converted file may differ from the length the source had by this much: 5 s, or 2 %, whichever is more. */
const DURATION_TOLERANCE_SECONDS = 5;
const DURATION_TOLERANCE_RATIO = 0.02;
/** How far a saved MKV may differ from the length the scan gave its title: the scan counts the disc's playlist, the MKV what was read. */
const SAVED_TOLERANCE_RATIO = 0.1;

type JobsFile = { jobs: RipJob[] };

/** What the queue needs of the library, so that a test can use a folder of its own. */
export type RipLibrary = {
    /** The folder of the category, or undefined when there is no media root. */
    folder(category: MovieCategory): string | undefined;
    /** Called when a file has been put in the library: the library looks again and records which TMDB entry the file is. */
    added(category: MovieCategory, file: string, tmdbId: number, kind: "movie" | "tv"): Promise<void>;
};

/** What the queue needs of the world around it. */
export type RipQueueDeps = {
    library: RipLibrary;
    /** Sends to the agent; false when it is not online. */
    send: (agentId: string, message: AgentWorkMessage) => boolean;
    /** The drive as the agent last reported it. */
    drive: (agentId: string, drive: string) => { hasDisc: boolean; label?: string } | undefined;
    /** What is in a file: ffprobe. */
    probe: (file: string) => Promise<ProbeResult>;
    /** Something the UI shows has changed. */
    changed: () => void;
};

/** Titles of a job that have to be ripped (again): what the service asks the agent for. */
export type RipRequest = { agentId: string; drive: string; job: string; titles: number[] };

/** The converted file of an item and the subtitle files next to it, once they are on VID's side. */
type Ingested = { file: string; subtitles: Array<{ suffix: string; file: string }> };

const INACTIVE: RipItemState[] = ["done", "canceled"];
/** What the agent goes on with while it is offline, and tells about when it is back. */
const KEEPS_FILES_ON_AGENT: RipItemState[] = ["ripping", "ripped", "converting"];

/** Steps of an item before its conversion: preparing the title (opening the disc) and saving it. */
const RIP_STEPS = 2;
/** The step after the conversion: the agent sends the files to VID. */
const UPLOAD_STEPS = 1;

/** A disc in a drive: where it is and what it is. */
export type DiscRef = { agentId: string; drive: string; label?: string; signature?: string };

const isDisc = (job: RipJob, disc: DiscRef) =>
    job.agentId === disc.agentId && job.drive === disc.drive && job.label === disc.label && job.signature !== undefined && job.signature === disc.signature;

const key = (job: string, title: number) => `${job}/${title}`;

class LibraryTakenError extends Error {
    constructor() {
        super("The library has this file already");
    }
}


/**
 * What is to become of the discs that are ripped: one job per confirmed plan, one item per title. It is saved, so it survives a restart of
 * VID. The job owns the episodes of its items until each is done, canceled or discarded, so a failed item still keeps its episode. The
 * files themselves stay on the agent's computer until the converted MP4 has arrived (`ingest`), been checked and put in the library.
 */
export class RipQueue {
    private jobs: RipJob[] = [];
    private readable = true;
    private timer?: NodeJS.Timeout;
    private readonly writer?: SerializedJsonWriter;
    /** ffprobe of the MKV on the agent, while the file is believed to be there. */
    private readonly probes = new Map<string, ProbeResult>();
    /** What the MP4 of an item must have. */
    private readonly expected = new Map<string, AgentConvertMessage["expected"]>();
    private readonly ingested = new Map<string, Ingested>();
    /** The items the agent is running ffmpeg for now. An item can be `converting` after that, waiting for its MP4 to be uploaded. */
    private readonly running = new Set<string>();
    /** How many audio tracks the plan kept, to tell when ffprobe of the file says something else. */
    private readonly plannedAudio = new Map<string, number>();
    /** The size of each title the scan said, and the speed meter of each title that is being saved. Not saved: after a restart there is no speed. */
    private readonly titleBytes = new Map<string, number>();
    private readonly titleSeconds = new Map<string, number>();
    private readonly meters = new Map<string, RipSpeedMeter>();

    constructor(
        private readonly file: string | undefined,
        private readonly deps: RipQueueDeps
    ) {
        if (file) {
            this.writer = new SerializedJsonWriter(file, (error) => AppLogger.warn(undefined, { message: "Could not save the rip jobs", error }));
        }
    }

    /**
     * Reads the jobs. What was on its way to or from the agent waits for the agent; what was filed by VID itself when it stopped is failed.
     * A file that exists and cannot be read is left alone.
     */
    async load(): Promise<void> {
        if (!this.file) {
            return;
        }
        try {
            const { jobs } = JSON.parse(await readFile(this.file, "utf8")) as JobsFile;
            const limit = Date.now() - FINISHED_KEEP_MS;
            this.jobs = (jobs ?? []).filter((job) => job.createdAt > limit || job.items.some((item) => !INACTIVE.includes(item.state)));
            for (const item of this.jobs.flatMap((job) => job.items)) {
                if (item.state === "ripping" || item.state === "ripped" || item.state === "converting") {
                    item.state = "waiting-for-agent";
                } else if (item.state === "verifying" || item.state === "filing") {
                    item.state = "failed";
                    item.error = "VID was restarted before the file was in the library";
                }
            }
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                this.readable = false;
                AppLogger.warn(undefined, { message: "Could not read the rip jobs, changes are not saved", error });
            }
        }
    }

    list(): RipJob[] {
        return this.jobs;
    }

    /**
     * The episodes of the season that the jobs have not finished with. The jobs of the disc that is in the drive `except` are left out:
     * they are the disc's own, and planning it again must give it the same episodes (ripping it again is refused, see `create`).
     */
    claimed(tmdbId: number, season: number, except?: DiscRef): Set<number> {
        return new Set(
            this.jobs
                .filter((job) => job.match.tmdbId === tmdbId && job.season === season)
                .filter((job) => !(except && isDisc(job, except)))
                .flatMap((job) => job.items.filter((item) => !INACTIVE.includes(item.state)).flatMap((item) => (item.episode === undefined ? [] : [item.episode])))
        );
    }

    /**
     * The items of the jobs of the disc that is in a drive (the same agent, drive, label and signature) for this film or season, by title. A canceled item
     * is not one: it has nothing left, and the title can be ripped again.
     */
    ownItems(disc: DiscRef, tmdbId: number, season: number | undefined): Map<number, RipItem> {
        const own = new Map<number, RipItem>();
        for (const job of this.jobs.filter((candidate) => isDisc(candidate, disc))) {
            if (job.match.tmdbId === tmdbId && job.season === season) {
                job.items.filter((item) => item.state !== "canceled").forEach((item) => own.set(item.title, item));
            }
        }
        return own;
    }

    /** Whether a job that is not finished is ripping the film. The jobs of the disc that is in the drive `except` are left out, as for `claimed`. */
    filmClaimed(tmdbId: number, except?: DiscRef): boolean {
        return this.jobs
            .filter((job) => job.match.tmdbId === tmdbId && job.match.kind === "movie")
            .filter((job) => !(except && isDisc(job, except)))
            .some((job) => job.items.some((item) => !INACTIVE.includes(item.state)));
    }

    /** Makes the job of a confirmed plan, its items ripping. Refused when a title is already on its way to the same file. */
    create(agentId: string, drive: string, label: string | undefined, plan: DiscPlan, disc: ClassifiedDisc): RipJob {
        const selected = plan.titles.filter((title) => title.selected);
        const { match } = plan;
        if (match.kind === "movie" && checkPlan(disc, plan, undefined, () => undefined).some((warning) => warning.type === "noEdition" || warning.type === "duplicateEdition")) {
            throw invalidState("planIncomplete", "Every title of a film after the first needs its own edition label");
        }
        const category: MovieCategory = match.kind === "tv" ? "tv" : plan.kids ? "kids" : "movies";
        const items: RipItem[] = selected.map((title, position) => {
            if (match.kind === "tv") {
                const episode = title.episode as number;
                const name = plan.episodes.find((candidate) => candidate.number === episode)?.name || `Episode ${episode}`;
                return { title: title.index, episode, category, file: episodeFile(match.title, plan.season as number, episode, name), state: "ripping" };
            }
            return { title: title.index, category, file: filmFile(match.title, match.year, position > 0 ? title.edition?.trim() : undefined), state: "ripping" };
        });
        for (const item of items) {
            if (this.pending(item.category, item.file)) {
                throw refuse(ErrorCodes.ALREADY_EXISTS, "pending", `${item.file} is on its way to the library already`, { name: item.file });
            }
        }
        const job: RipJob = {
            id: randomBytes(16).toString("hex"),
            agentId,
            drive,
            label,
            signature: discSignature(disc),
            match: { tmdbId: match.tmdbId, kind: match.kind, title: match.title, year: match.year, originalLanguage: match.originalLanguage },
            season: plan.season,
            audioLanguages: plan.audioLanguages,
            subtitleLanguages: plan.subtitleLanguages,
            createdAt: Date.now(),
            items,
        };
        for (const item of items) {
            const scanned = disc.titles.find((title) => title.index === item.title);
            if (scanned?.sizeBytes) {
                this.titleBytes.set(key(job.id, item.title), scanned.sizeBytes);
            }
            if (scanned?.durationSeconds) {
                this.titleSeconds.set(key(job.id, item.title), scanned.durationSeconds);
            }
        }
        this.expectedAudio(job, disc);
        this.expectedSteps(job, disc);
        this.jobs.push(job);
        this.changed();
        return job;
    }

    /** The MKV of a title is on the agent's computer. It is converted as soon as the agent is free. */
    titleSaved(agentId: string, message: AgentRipTitleSavedMessage) {
        const item = this.item(agentId, message.job, message.title);
        if (item?.state !== "ripping") {
            return;
        }
        const id = key(message.job, message.title);
        const scanned = this.titleSeconds.get(id);
        const saved = Number(message.probe.format.duration) || 0;
        if (scanned && Math.abs(saved - scanned) > scanned * SAVED_TOLERANCE_RATIO) {
            // The scan and the rip do not mean the same title: nothing wrong may reach the library.
            this.meters.delete(id);
            this.set(item, {
                state: "failed",
                error: `The saved title is ${Math.round(saved)} s long, the scan said ${Math.round(scanned)} s`,
                percent: undefined,
                speed: undefined,
            });
            return;
        }
        this.probes.set(id, message.probe);
        this.meters.delete(id);
        this.set(item, { state: "ripped", sizeBytes: message.sizeBytes, percent: undefined, speed: undefined });
        this.pump(agentId);
    }

    /** The rip of the titles ended: all saved (`files`), or stopped (`canceled`), or failed (`error`). */
    ripEnded(agentId: string, job: string, titles: number[], result: { files?: RippedTitle[]; error?: string; canceled?: boolean }) {
        const found = this.jobs.find((candidate) => candidate.id === job && candidate.agentId === agentId);
        if (!found) {
            return;
        }
        for (const item of found.items) {
            if (result.canceled && item.state === "ripping") {
                this.probes.delete(key(job, item.title));
                this.meters.delete(key(job, item.title));
                this.set(item, { state: "canceled", percent: undefined, speed: undefined });
            } else if (titles.includes(item.title) && item.state === "ripping") {
                const saved = result.files?.find((file) => file.title === item.title);
                this.meters.delete(key(job, item.title));
                this.set(item, saved ? { state: "ripped", sizeBytes: saved.sizeBytes, percent: undefined, speed: undefined } : { state: "failed", error: result.error || "The title was not saved", percent: undefined, speed: undefined });
            }
        }
    }

    /** How far the title is ripped, for the item. */
    ripProgress(agentId: string, job: string, title: number, percent: number | undefined, stage?: string): RipSpeed | undefined {
        const item = this.item(agentId, job, title);
        if (item?.state !== "ripping") {
            return undefined;
        }
        const id = key(job, title);
        const bytes = this.titleBytes.get(id);
        const meter = this.meters.get(id) ?? new RipSpeedMeter();
        this.meters.set(id, meter);
        const speed = percent === undefined || bytes === undefined ? undefined : meter.add(Date.now(), percent, bytes);
        // No percent = the agent is preparing the title (step 1), then it saves it (step 2). The conversion has at least one more step.
        const rounded = percent === undefined ? undefined : Math.min(100, Math.round(percent));
        this.set(item, { percent: rounded, stage, speed, step: percent === undefined ? 1 : 2, steps: item.steps ?? RIP_STEPS + 1 }, false);
        return speed;
    }

    /** What the titles of a job that come after this one, among `titles`, are going to take to read: the scan's sizes. */
    bytesAfter(job: string, titles: number[], title: number): number {
        return titles.slice(titles.indexOf(title) + 1).reduce((sum, next) => sum + (this.titleBytes.get(key(job, next)) ?? 0), 0);
    }

    convertProgress(agentId: string, message: AgentConvertProgressMessage) {
        const item = this.item(agentId, message.job, message.title);
        // A late upload report of a title that is being converted again is not true any more.
        if (message.upload && this.running.has(key(message.job, message.title))) {
            return;
        }
        if (item?.state === "converting") {
            const phases = message.phases ?? 1;
            const steps = RIP_STEPS + phases + UPLOAD_STEPS;
            this.set(item, { percent: Math.min(100, Math.round(message.percent)), stage: message.stage, speed: message.speed, step: message.upload ? steps : RIP_STEPS + (message.phase ?? 1), steps }, false);
        }
    }

    /** The agent made the MP4 (it is on its way) or failed to. Another conversion may start. */
    convertResult(agentId: string, message: AgentConvertResultMessage) {
        const item = this.item(agentId, message.job, message.title);
        this.running.delete(key(message.job, message.title));
        if (item?.state !== "converting") {
            this.pump(agentId);
            return;
        }
        if (message.error) {
            this.set(item, { state: "failed", error: message.error, percent: undefined, stage: undefined, step: undefined, steps: undefined });
        } else {
            this.set(item, { percent: 100, outputBytes: message.outputBytes, stage: undefined, step: undefined, steps: undefined });
        }
        this.pump(agentId);
    }

    /**
     * The converted MP4 (and its subtitle files) have arrived on VID's side: they are checked against what was expected, and moved into the
     * library. The caller gives the files up: they are moved, or removed when the item fails for good.
     */
    async ingest(job: string, title: number, file: string, subtitles: Ingested["subtitles"]): Promise<boolean> {
        const found = this.jobs.find((candidate) => candidate.id === job);
        const item = found?.items.find((candidate) => candidate.title === title);
        if (!found || item?.state !== "converting") {
            throw invalidState("noItem", "There is no such item waiting for its file");
        }
        this.ingested.set(key(job, title), { file, subtitles });
        await this.finish(found, item);
        return found.items.find((candidate) => candidate.title === title)?.state === "done";
    }

    /** Throws unless the item belongs to the agent and waits for its MP4 (and subtitle files): what an upload of the agent needs. */
    awaitingFile(agentId: string, job: string, title: number) {
        if (this.item(agentId, job, title)?.state !== "converting") {
            throw invalidState("noItem", "There is no such item waiting for its file");
        }
    }

    /**
     * Tries every failed or canceled item of the job again. One with its converted file here is checked and filed again; one with its MKV on
     * the agent is converted again; the rest have to be ripped again, all in one run: the caller does that for the returned request, and
     * tells `ripAgain` when it has begun. That needs the same disc in the same drive, and is checked before anything is changed.
     */
    retryJob(job: string): RipRequest | undefined {
        const found = this.jobs.find((candidate) => candidate.id === job);
        const items = found?.items.filter((candidate) => ["failed", "canceled"].includes(candidate.state)) ?? [];
        if (!found || items.length === 0) {
            throw invalidState("nothingToRetry", "There is nothing in the job to try again");
        }
        const reRip = items.filter((item) => !this.probes.has(key(job, item.title)) && !this.ingested.has(key(job, item.title)));
        if (reRip.length > 0) {
            const drive = this.deps.drive(found.agentId, found.drive);
            if (!drive?.hasDisc || drive.label !== found.label) {
                throw notReady("discMissing", "The disc is not in the drive it was ripped in");
            }
        }
        for (const item of items.filter((candidate) => !reRip.includes(candidate))) {
            if (this.ingested.has(key(job, item.title))) {
                this.set(item, { state: "converting", error: undefined });
                void this.finish(found, item);
            } else {
                // The agent may have its MP4 already (VID lost track of it in a restart): it makes it again.
                this.deps.send(found.agentId, { type: "item_reconvert", job, title: item.title });
                this.set(item, { state: "ripped", error: undefined });
            }
        }
        this.pump(found.agentId);
        return reRip.length > 0 ? { agentId: found.agentId, drive: found.drive, job, titles: reRip.map((item) => item.title) } : undefined;
    }

    /** The titles of the request are being ripped again. */
    ripAgain({ agentId, job, titles }: RipRequest) {
        for (const item of this.jobs.find((candidate) => candidate.id === job && candidate.agentId === agentId)?.items ?? []) {
            if (titles.includes(item.title)) {
                this.set(item, { state: "ripping", error: undefined, percent: undefined, speed: undefined });
            }
        }
    }

    /**
     * Makes the MP4 of the item again from the MKV on the agent. For an item that failed, or whose MP4 is made and waits for its upload or
     * its checks. The converted file here (if any) is dropped, the agent drops its own, and the conversion starts as the agent is free.
     */
    reconvert(job: string, title: number) {
        const found = this.jobs.find((candidate) => candidate.id === job);
        const item = found?.items.find((candidate) => candidate.title === title);
        const id = key(job, title);
        const idle = item?.state === "failed" || item?.state === "stopped" || (item?.state === "converting" && !this.running.has(id));
        if (!found || !item || !idle || !this.probes.has(id)) {
            throw invalidState(
                "notReconvertable",
                "Only an item whose MKV is on the agent, and that is not being converted, can be converted again"
            );
        }
        if (!this.deps.send(found.agentId, { type: "item_reconvert", job, title })) {
            throw notReady("agentOffline", "The agent is offline");
        }
        const staged = this.ingested.get(id);
        if (staged) {
            fs.rmSync(staged.file, { force: true });
            staged.subtitles.forEach((subtitle) => fs.rmSync(subtitle.file, { force: true }));
            this.ingested.delete(id);
        }
        this.expected.delete(id);
        this.set(item, {
            state: "ripped",
            error: undefined,
            percent: undefined,
            stage: undefined,
            step: undefined,
            steps: undefined,
            outputBytes: undefined,
        });
        this.pump(found.agentId);
    }

    /**
     * Stops the conversion the agent runs for the item. The item is `stopped` at once and keeps its episode; the slot of the agent stays taken
     * (`running`) until the agent has ended ffmpeg and says so, so that the next title does not start on a busy machine.
     */
    stopConvert(job: string, title: number) {
        const found = this.jobs.find((candidate) => candidate.id === job);
        const item = found?.items.find((candidate) => candidate.title === title);
        if (!found || item?.state !== "converting" || !this.running.has(key(job, title))) {
            throw invalidState("notStoppable", "Only a conversion that is running can be stopped");
        }
        if (!this.deps.send(found.agentId, { type: "convert_cancel", job, title })) {
            throw notReady("agentOffline", "The agent is offline");
        }
        this.expected.delete(key(job, title));
        this.set(item, { state: "stopped", percent: undefined, stage: undefined, step: undefined, steps: undefined, speed: undefined });
    }

    /**
     * For an item that failed because the library has its file already: the old file and its subtitle files are moved to the trash folder of
     * the category, and the new file is put in their place (checked and filed again, or made again from the MKV when VID has lost the MP4).
     */
    replace(job: string, title: number) {
        const found = this.jobs.find((candidate) => candidate.id === job);
        const item = found?.items.find((candidate) => candidate.title === title);
        const id = key(job, title);
        if (!found || !item || item.state !== "failed" || !item.libraryTaken) {
            throw invalidState("notReplaceable", "Only an item that failed because the library has its file already can replace it");
        }
        const folder = this.deps.library.folder(item.category);
        if (!folder) {
            throw notReady("noMediaFolder", "There is no media folder to put the file in");
        }
        if (!this.ingested.has(id) && !this.probes.has(id)) {
            throw invalidState("notReplaceable", "The new file is gone: neither VID nor the agent has it");
        }
        const staged = this.ingested.get(id);
        if (!staged) {
            // The agent's own MP4 is dropped by the reconversion: send first, so that an offline agent refuses before the library changes.
            this.reconvert(job, title);
        }
        this.moveToTrash(folder, item.file);
        if (staged) {
            this.set(item, { state: "converting", error: undefined });
            void this.finish(found, item);
        }
    }

    /**
     * For a film that failed because the library has its file already: the new file is filed next to the old one as another edition, under
     * `edition` (`Title (Year) - Edition.mp4`). The old file stays. The new file is checked and filed again, or made again from the MKV when VID
     * has lost the MP4.
     */
    addEdition(job: string, title: number, edition: string) {
        const found = this.jobs.find((candidate) => candidate.id === job);
        const item = found?.items.find((candidate) => candidate.title === title);
        const id = key(job, title);
        if (!found || !item || item.state !== "failed" || !item.libraryTaken || found.match.kind !== "movie") {
            throw invalidState("notEditable", "Only a film that failed because the library has its file already can be added as an edition");
        }
        const label = edition.trim();
        if (!label) {
            throw invalidState("noEditionLabel", "An edition needs a label");
        }
        const folder = this.deps.library.folder(item.category);
        if (!folder) {
            throw notReady("noMediaFolder", "There is no media folder to put the file in");
        }
        if (!this.ingested.has(id) && !this.probes.has(id)) {
            throw invalidState("notEditable", "The new file is gone: neither VID nor the agent has it");
        }
        const file = filmFile(found.match.title, found.match.year, label);
        if (this.pending(item.category, file) || fs.existsSync(path.join(folder, file))) {
            throw refuse(ErrorCodes.ALREADY_EXISTS, "pending", `${file} is in the library or on its way there already`, { name: file });
        }
        const staged = this.ingested.get(id);
        if (!staged) {
            // The agent's own MP4 is dropped by the reconversion: send first, so that an offline agent refuses before the item changes.
            this.reconvert(job, title);
        }
        this.set(item, { file, error: undefined, ...(staged && { state: "converting" as const }) });
        if (staged) {
            void this.finish(found, item);
        }
    }

    /** Takes the item off its job: its episode is free again. The job goes with its last item. */
    discard(job: string, title: number) {
        const found = this.jobs.find((candidate) => candidate.id === job);
        const item = found?.items.find((candidate) => candidate.title === title);
        if (!found || !item || !["done", "failed", "canceled", "stopped", "waiting-for-agent"].includes(item.state)) {
            throw invalidState("notDiscardable", "Only an item that is done, failed, stopped, canceled or waiting can be discarded");
        }
        const id = key(job, title);
        const staged = this.ingested.get(id);
        if (staged) {
            fs.rmSync(staged.file, { force: true });
            staged.subtitles.forEach((subtitle) => fs.rmSync(subtitle.file, { force: true }));
        }
        for (const map of [this.probes, this.expected, this.ingested, this.plannedAudio]) {
            map.delete(id);
        }
        this.running.delete(id);
        // Its files on the agent go too. An agent that is offline keeps them: they are leftovers the agent's temp space shows.
        this.deps.send(found.agentId, { type: "item_remove", job, title });
        found.items = found.items.filter((candidate) => candidate !== item);
        if (found.items.length === 0) {
            this.jobs = this.jobs.filter((candidate) => candidate !== found);
        }
        this.changed();
    }

    /** The agent is gone. It goes on ripping and keeps its files, so what it had waits for the list it sends when it is back. */
    disconnected(agentId: string) {
        for (const job of this.jobs.filter((candidate) => candidate.agentId === agentId)) {
            job.items.forEach((item) => this.running.delete(key(job.id, item.title)));
        }
        for (const item of this.itemsOf(agentId)) {
            if (KEEPS_FILES_ON_AGENT.includes(item.state)) {
                this.set(item, { state: "waiting-for-agent", percent: undefined });
            }
        }
    }

    /**
     * What the agent says it has on its disk. The items that waited for it are settled by it: still ripping, saved (with the probe, which VID
     * does not keep over a restart), failed, or gone (the files were deleted on the agent's computer).
     */
    reconcile(agentId: string, items: AgentItem[]) {
        for (const job of this.jobs.filter((candidate) => candidate.agentId === agentId)) {
            // An item that is in the library while the agent still has its files: the agent did not hear that it was filed.
            for (const reported of items.filter((candidate) => candidate.job === job.id && candidate.state !== "failed")) {
                if (job.items.some((item) => item.title === reported.title && item.state === "done")) {
                    this.deps.send(agentId, { type: "item_filed", job: job.id, title: reported.title });
                }
            }
            // A stopped item stays stopped over a restart of VID: only the probe it needs to be converted again is taken from the agent.
            for (const item of job.items.filter(
                (candidate) => candidate.state === "stopped" && !this.probes.has(key(job.id, candidate.title))
            )) {
                const reported = items.find((candidate) => candidate.job === job.id && candidate.title === item.title);
                if (reported?.probe && reported.state !== "failed" && reported.state !== "ripping") {
                    this.probes.set(key(job.id, item.title), reported.probe);
                }
            }
            // A failed item (e.g. the library had its file) whose files are still on the agent can be converted again or replaced.
            for (const item of job.items.filter(
                (candidate) => candidate.state === "failed" && !this.probes.has(key(job.id, candidate.title))
            )) {
                const reported = items.find((candidate) => candidate.job === job.id && candidate.title === item.title);
                if (reported?.probe && reported.state !== "failed" && reported.state !== "ripping") {
                    this.probes.set(key(job.id, item.title), reported.probe);
                }
            }
            for (const item of job.items.filter((candidate) => candidate.state === "waiting-for-agent")) {
                const reported = items.find((candidate) => candidate.job === job.id && candidate.title === item.title);
                if (reported?.state === "ripping") {
                    this.set(item, { state: "ripping" });
                } else if ((reported?.state === "ripped" || reported?.state === "converting" || reported?.state === "converted") && reported.probe) {
                    this.probes.set(key(job.id, item.title), reported.probe);
                    // A converted title waits on the agent for its upload: it counts as converting until it is filed.
                    if (reported.state === "converting") {
                        this.running.add(key(job.id, item.title));
                    }
                    this.set(item, reported.state === "ripped" ? { state: "ripped", sizeBytes: reported.sizeBytes } : { state: "converting", sizeBytes: reported.sizeBytes, outputBytes: reported.outputBytes, percent: reported.state === "converted" ? 100 : 0 });
                } else {
                    this.probes.delete(key(job.id, item.title));
                    this.set(item, { state: "failed", error: (reported?.state === "failed" && reported.error) || "The files on the agent's computer are gone" });
                }
            }
        }
        this.pump(agentId);
    }

    /** The rips that are running on the agent as far as the jobs say: the titles of each job and drive that are ripping. */
    ripsOf(agentId: string): Array<{ job: string; drive: string; titles: number[] }> {
        return this.jobs
            .filter((job) => job.agentId === agentId)
            .map((job) => ({ job: job.id, drive: job.drive, titles: job.items.filter((item) => item.state === "ripping").map((item) => item.title) }))
            .filter((rip) => rip.titles.length > 0);
    }

    /** Saves at once what has not been saved yet. */
    async flush(): Promise<void> {
        if (!this.timer || !this.writer) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = undefined;
        await this.writer.write({ jobs: this.jobs.map((job) => ({ ...job, items: job.items.map((item) => ({ ...item, percent: undefined, stage: undefined, step: undefined, steps: undefined, speed: undefined })) })) } satisfies JobsFile);
    }

    /** Whether a title is on its way to the file already: any item with the file that is not done or canceled. */
    private pending(category: MovieCategory, file: string): boolean {
        return this.jobs.some((job) => job.items.some((item) => item.category === category && item.file === file && !INACTIVE.includes(item.state)));
    }

    /** The steps of each item as far as the scan says: preparing, saving, the MP4, and one per wanted language of the picture subtitles (the conversion corrects it). */
    private expectedSteps(job: RipJob, disc: ClassifiedDisc) {
        const wanted = new Set(job.subtitleLanguages.map(canonicalLanguage));
        for (const item of job.items) {
            const streams = disc.titles.find((title) => title.index === item.title)?.streams ?? [];
            const pictures = new Set(
                streams
                    .filter((stream) => stream.type === "subtitles" && stream.language && !isTextSubtitleCodec(stream.codec))
                    .map((stream) => canonicalLanguage(stream.language as string))
                    .filter((language) => wanted.has(language))
            );
            item.steps = RIP_STEPS + 1 + pictures.size + UPLOAD_STEPS;
        }
    }

    private expectedAudio(job: RipJob, disc: ClassifiedDisc) {
        for (const item of job.items) {
            const streams = disc.titles.find((title) => title.index === item.title)?.streams.filter((stream) => stream.type === "audio") ?? [];
            this.plannedAudio.set(key(job.id, item.title), selectAudio(streams, { originalLanguage: job.match.originalLanguage, wanted: job.audioLanguages }).length);
        }
    }

    private item(agentId: string, job: string, title: number): RipItem | undefined {
        return this.jobs.find((candidate) => candidate.id === job && candidate.agentId === agentId)?.items.find((candidate) => candidate.title === title);
    }

    private itemsOf(agentId: string): RipItem[] {
        return this.jobs.filter((job) => job.agentId === agentId).flatMap((job) => job.items);
    }

    /** Starts the conversion of the oldest saved title, unless the agent is converting one: it does one at a time. */
    private pump(agentId: string) {
        if (this.jobs.some((job) => job.agentId === agentId && job.items.some((item) => this.running.has(key(job.id, item.title))))) {
            return;
        }
        for (const job of this.jobs.filter((candidate) => candidate.agentId === agentId)) {
            for (const item of job.items.filter((candidate) => candidate.state === "ripped")) {
                const probe = this.probes.get(key(job.id, item.title));
                if (probe && this.convert(job, item, probe)) {
                    return;
                }
            }
        }
    }

    /** Asks the agent to convert the title. False when it was not possible, and the item has failed. */
    private convert(job: RipJob, item: RipItem, probe: ProbeResult): boolean {
        try {
            const plan = planConversion([probe], { originalLanguage: job.match.originalLanguage, audioLanguages: job.audioLanguages, subtitleLanguages: job.subtitleLanguages });
            const planned = this.plannedAudio.get(key(job.id, item.title));
            if (planned !== undefined && planned !== plan.expected.audioTracks) {
                AppLogger.warn(undefined, { message: `${item.file}: the plan kept ${planned} audio tracks, the file has ${plan.expected.audioTracks} to keep` });
            }
            const message: AgentConvertMessage = {
                type: "convert",
                job: job.id,
                title: item.title,
                ffmpegArgs: plan.ffmpegArgs,
                subtitleTracks: plan.subtitleTracks.map(({ suffix, ffmpegArgs }) => ({ suffix, ffmpegArgs })),
                pictureSubtitles: plan.pictureSubtitles,
                expected: plan.expected,
            };
            if (!this.deps.send(job.agentId, message)) {
                return false;
            }
            this.expected.set(key(job.id, item.title), plan.expected);
            this.running.add(key(job.id, item.title));
            this.set(item, { state: "converting", percent: 0, stage: undefined, step: RIP_STEPS + 1, steps: RIP_STEPS + 1 + plan.pictureSubtitles.length + UPLOAD_STEPS });
            return true;
        } catch (error) {
            this.probes.delete(key(job.id, item.title));
            this.set(item, { state: "failed", error: error instanceof Error ? error.message : String(error) });
            return false;
        }
    }

    /** Checks the converted file and puts it in the library. A failure keeps the file here for another try. */
    private async finish(job: RipJob, item: RipItem): Promise<void> {
        const id = key(job.id, item.title);
        const staged = this.ingested.get(id) as Ingested;
        try {
            this.set(item, { state: "verifying", percent: undefined });
            await this.verify(staged.file, this.expected.get(id));
            this.set(item, { state: "filing" });
            const folder = this.deps.library.folder(item.category);
            if (!folder) {
                throw new Error("There is no media folder to put the file in");
            }
            const destination = path.join(folder, item.file);
            const base = destination.slice(0, destination.length - path.extname(destination).length);
            if ([destination, ...staged.subtitles.map((subtitle) => `${base}${subtitle.suffix}`)].some((file) => fs.existsSync(file))) {
                throw new LibraryTakenError();
            }
            fs.mkdirSync(path.dirname(destination), { recursive: true });
            for (const subtitle of staged.subtitles) {
                this.moveInto(subtitle.file, `${base}${subtitle.suffix}`);
            }
            this.moveInto(staged.file, destination);
            await this.deps.library.added(item.category, item.file, job.match.tmdbId, job.match.kind);
            for (const map of [this.probes, this.expected, this.ingested, this.plannedAudio]) {
                map.delete(id);
            }
            this.set(item, { state: "done", error: undefined });
            this.deps.send(job.agentId, { type: "item_filed", job: job.id, title: item.title });
        } catch (error) {
            AppLogger.warn(undefined, { message: `Could not put ${item.file} in the library`, error });
            this.set(item, { state: "failed", error: error instanceof Error ? error.message : String(error), libraryTaken: error instanceof LibraryTakenError || undefined });
        }
        this.pump(job.agentId);
    }

    private async verify(file: string, expected: AgentConvertMessage["expected"] | undefined) {
        const info = await this.deps.probe(file).catch(() => {
            throw new Error("The converted file cannot be read");
        });
        if (!expected) {
            return;
        }
        const duration = Number(info.format.duration) || 0;
        const tolerance = Math.max(DURATION_TOLERANCE_SECONDS, expected.durationSeconds * DURATION_TOLERANCE_RATIO);
        if (Math.abs(duration - expected.durationSeconds) > tolerance) {
            throw new Error(`The converted file is ${Math.round(duration)} s long, it should be ${Math.round(expected.durationSeconds)} s`);
        }
        const audio = info.streams.filter((stream) => stream.codec_type === "audio").length;
        if (audio !== expected.audioTracks) {
            throw new Error(`The converted file has ${audio} audio tracks, it should have ${expected.audioTracks}`);
        }
    }

    /** Moves the file in the library and the subtitle files next to it into the trash folder of the category, and removes what has been there too long. */
    private moveToTrash(folder: string, file: string) {
        const trash = path.join(folder, TRASH_FOLDER);
        fs.mkdirSync(trash, { recursive: true });
        const dir = path.join(folder, path.dirname(file));
        const stem = path.basename(file, path.extname(file));
        const stamp = new Date().toISOString().replace(/[:.]/g, "-");
        const now = new Date();
        const old = fs
            .readdirSync(dir)
            .filter((name) => name === path.basename(file) || (name.startsWith(`${stem}.`) && name.toLowerCase().endsWith(".vtt")));
        for (const name of old) {
            const target = path.join(trash, `${stamp}-${name}`);
            fs.renameSync(path.join(dir, name), target);
            // The time in the trash counts from now, not from when the file was written.
            fs.utimesSync(target, now, now);
        }
        for (const name of fs.readdirSync(trash)) {
            if (Date.now() - fs.statSync(path.join(trash, name)).mtimeMs > TRASH_KEEP_MS) {
                fs.rmSync(path.join(trash, name), { force: true });
            }
        }
    }

    /** Moves a file, through a partial file next to the destination so that a stop never leaves half a file under its name. */
    private moveInto(source: string, destination: string) {
        const partial = `${destination}.partial${path.extname(destination)}`;
        try {
            fs.renameSync(source, partial);
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "EXDEV") {
                throw error;
            }
            fs.copyFileSync(source, partial);
            fs.rmSync(source, { force: true });
        }
        fs.renameSync(partial, destination);
    }

    private set(item: RipItem, patch: Partial<RipItem>, save = true) {
        if (patch.state && patch.state !== "failed") {
            item.libraryTaken = undefined;
        }
        Object.assign(item, patch);
        if (save) {
            this.changed();
        } else {
            this.deps.changed();
        }
    }

    private changed() {
        this.deps.changed();
        if (!this.readable) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
    }
}
