import { AppErrorV2, AppLogger, createStreamSigner } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import {
    AGENT_AUTH_CONTEXT,
    AgentDrive,
    AgentDriveInfo,
    AgentCloseTrayMessage,
    AgentEjectMessage,
    AgentStopMessage,
    AgentUpdateNowMessage,
    AgentUpdateStateMessage,
    AgentItem,
    AgentInfo,
    AgentTempInfo,
    AgentRegisterRequest,
    AgentRegisterResponse,
    AgentConvertMessage,
    AgentWorkMessage,
    AgentConvertProgressMessage,
    AgentConvertResultMessage,
    AgentRipCancelMessage,
    AgentRipMessage,
    AgentRipTitleSavedMessage,
    AgentScanMessage,
    AgentsState,
    ClassifiedDisc,
    DiscIdentity,
    DiscPlan,
    SeasonEpisode,
    DiscPlanParams,
    DiscScan,
    DriveRip,
    DriveScan,
    RippedTitle,
} from "@vid/common";
import axios from "axios";
import { createHash, createPublicKey, verify } from "crypto";
import { WebSocket } from "ws";
import { VideoServerWebSocketManager } from "../ws/VideoServerWebSocketManager";
import { movieService } from "../movie/movie.service";
import { itemId } from "../movie/movie-scanner";
import { movieConfig } from "../movie/movie.config";
import { probe } from "../movie/ffmpeg";
import { tmdbClient } from "../movie/tmdb-client";
import { classifyTitles } from "./classify-titles";
import { invalidState, notReady } from "./agent-errors";
import { DiscRef, RipQueue, RipRequest } from "./rip-queue";
import { buildPlan, checkPlan, EpisodeTaken } from "./plan-disc";
import { discSignature } from "./disc-signature";
import { fetchMatch, identifyByAddress, identifyByText, identifyDisc, labelTexts, parseTmdbAddress } from "./identify-disc";
import { latestAgentVersion } from "./agent-update";
import { agentConfig, MAX_PENDING_AGENTS, PENDING_EXPIRY_MS } from "./agent.config";
import { AgentRecord, AgentStore } from "./agent-store";

const AGENTS_TOPIC = "agents";
/** Close code of a connection that is cut because the agent was revoked. */
const REVOKED_CLOSE_CODE = 4001;
/** Close code of a connection that is replaced by a newer one of the same agent. */
const REPLACED_CLOSE_CODE = 4002;

/** Tokens are signed with a key of their own, so they pass nowhere but here. */
const signer = createStreamSigner("vid-agent");

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such agent", params: { resource: "agent" } });
const unauthorized = () => new AppErrorV2({ code: ErrorCodes.UNAUTHORIZED, message: "The agent token is missing, wrong or expired" });

const toInfo = (agent: AgentRecord, online: boolean, drives: AgentDriveInfo[] = [], temp?: AgentTempInfo, update?: AgentInfo["update"]): AgentInfo => ({
    temp,
    update,
    latestVersion: latestAgentVersion(),
    lastSeries: agent.lastSeries,
    id: agent.id,
    name: agent.name,
    fingerprint: agent.fingerprint,
    status: agent.status,
    version: agent.version,
    online,
    lastSeen: agent.lastSeen,
    drives,
});

/**
 * The machines that rip and convert for VID. An agent registers with its public key and waits until a user accepts it in the UI
 * (the real gate: nothing of a pending agent is trusted). Then it proves the key on every connection by signing a nonce, and gets
 * a token for the HTTP calls. The token is checked against the registry on every use, so a revoked agent is out at once.
 */
class AgentService {
    private readonly store = new AgentStore(agentConfig.file);
    /** The rip jobs, whichever agent they are on. They also hold the episodes that are spoken for once a plan is ripped. */
    private readonly queue = new RipQueue(agentConfig.jobsFile, {
        library: {
            folder: (category) => movieConfig.folder(category),
            added: async (category, file, tmdbId, kind) => {
                await movieService.scan();
                await movieService.setMatch(itemId(category, file), tmdbId, kind);
            },
        },
        send: (agentId, message) => this.sendTo(agentId, message),
        drive: (agentId, drive) => this.drives.get(agentId)?.find((d) => d.id === drive),
        probe,
        changed: () => this.pushState(),
    });
    /** The job and titles of the rip that each drive is running, by agent id and drive, while it is. */
    private readonly ripRuns = new Map<string, { job: string; titles: number[] }>();
    /** The open, authenticated connections. */
    private readonly sockets = new Map<string, WebSocket>();
    /** What each online agent last reported. Not saved: an agent reports again on every connection. */
    private readonly drives = new Map<string, AgentDrive[]>();
    /** What the temp folder of an online agent takes and has free, as it last said. */
    private readonly spaces = new Map<string, { usedBytes: number; freeBytes: number }>();
    /** What an online agent last said about its update. Not saved: it is a line on the card for as long as the agent stays connected. */
    private readonly updates = new Map<string, { state: AgentUpdateStateMessage["state"]; error?: string }>();
    /** The items an online agent last reported: what is on its disk. */
    private readonly reported = new Map<string, AgentItem[]>();
    /** The scan of the disc in each drive, by agent id and drive. Dropped when the disc leaves the drive. */
    private readonly scans = new Map<string, Map<string, { label?: string; scan: DriveScan }>>();
    /** Who the disc in each drive is, by agent id and drive. Dropped together with the scan. */
    private readonly identities = new Map<string, Map<string, DiscIdentity>>();
    /** What is to be ripped of the disc in each drive, once the user has chosen who it is. Dropped with the scan. */
    private readonly plans = new Map<string, Map<string, DiscPlan>>();
    /** The rip of the plan in each drive, by agent id and drive. Dropped with the plan. */
    private readonly rips = new Map<string, Map<string, DriveRip>>();
    private readonly wsManager = VideoServerWebSocketManager.getInstance();

    load(): Promise<void> {
        return Promise.all([this.store.load(), this.queue.load()]).then(() => undefined);
    }

    flush(): Promise<void> {
        return Promise.all([this.store.flush(), this.queue.flush()]).then(() => undefined);
    }

    /**
     * Records an agent, or answers for one that is known. Asking again is how a pending agent finds out that it was accepted. The name
     * and version are only taken from an agent that is still pending: an accepted one cannot be renamed by anyone on the network.
     */
    register(request: AgentRegisterRequest): AgentRegisterResponse {
        this.forgetStalePending();
        const der = Buffer.from(request.publicKey, "base64");
        try {
            if (createPublicKey({ key: der, format: "der", type: "spki" }).asymmetricKeyType !== "ed25519") {
                throw new Error("not an Ed25519 key");
            }
        } catch {
            throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "The public key is not an Ed25519 key" });
        }
        const fingerprint = createHash("sha256").update(der).digest("hex");
        const id = fingerprint.slice(0, 16);
        const now = Date.now();

        const known = this.store.get(id);
        if (known) {
            if (known.status === "pending") {
                this.store.update(known, { name: request.name, version: request.version, lastSeen: now });
                this.pushState();
            }
            return { id, status: known.status };
        }
        if (this.store.all().filter((agent) => agent.status === "pending").length >= MAX_PENDING_AGENTS) {
            throw new AppErrorV2({
                code: ErrorCodes.SYSTEM_BUSY,
                message: "Too many agents are waiting to be accepted",
                params: { max: MAX_PENDING_AGENTS },
            });
        }
        this.store.add({
            id,
            name: request.name,
            publicKey: request.publicKey,
            fingerprint,
            status: "pending",
            version: request.version,
            createdAt: now,
            lastSeen: now,
        });
        AppLogger.info(undefined, { message: `Agent ${request.name} (${id}) is waiting to be accepted` });
        this.pushState();
        return { id, status: "pending" };
    }

    state(): AgentsState {
        this.forgetStalePending();
        return { startUrl: agentConfig.startUrl, agents: this.store.all().map((agent) => toInfo(agent, this.sockets.has(agent.id), this.driveInfos(agent.id), this.tempInfo(agent.id), this.updates.get(agent.id))), jobs: this.queue.list() };
    }

    /** Adds the socket to the ones that get `agents_state`, and answers with the current state. */
    subscribe(socket: WebSocket): AgentsState {
        this.wsManager.joinTopic(socket, AGENTS_TOPIC);
        return this.state();
    }

    accept(id: string): AgentInfo {
        const agent = this.require(id);
        if (agent.status !== "pending") {
            throw new AppErrorV2({
                code: ErrorCodes.INVALID_STATE,
                message: "Only a pending agent can be accepted",
                params: { status: agent.status },
            });
        }
        this.store.update(agent, { status: "accepted" });
        AppLogger.info(undefined, { message: `Agent ${agent.name} (${id}) was accepted` });
        this.pushState();
        return toInfo(agent, false);
    }

    /** The agent is disconnected at once, and its key can never link again. */
    revoke(id: string): AgentInfo {
        const agent = this.require(id);
        if (agent.status === "revoked") {
            throw invalidState("revoked", "The agent is already revoked");
        }
        this.store.update(agent, { status: "revoked" });
        this.sockets.get(id)?.close(REVOKED_CLOSE_CODE, "revoked");
        AppLogger.info(undefined, { message: `Agent ${agent.name} (${id}) was revoked` });
        this.pushState();
        return toInfo(agent, false);
    }

    /** Takes a revoked agent off the list. The agent has no connection and no state any more: revoking closed it. */
    remove(id: string) {
        const agent = this.require(id);
        if (agent.status !== "revoked") {
            throw invalidState("notRevoked", "Only a revoked agent can be removed");
        }
        this.store.remove(id);
        AppLogger.info(undefined, { message: `Agent ${agent.name} (${id}) was removed` });
        this.pushState();
    }

    /** The accepted agent with the id, or undefined. What a connection may be opened for. */
    findAccepted(id: string): AgentRecord | undefined {
        const agent = this.store.get(id);
        return agent?.status === "accepted" ? agent : undefined;
    }

    /** True when the signature is the agent's over the nonce of the connection. */
    verifyChallenge(agent: AgentRecord, nonce: Buffer, signature: string): boolean {
        const key = createPublicKey({ key: Buffer.from(agent.publicKey, "base64"), format: "der", type: "spki" });
        return verify(null, Buffer.concat([Buffer.from(AGENT_AUTH_CONTEXT), nonce]), key, Buffer.from(signature, "base64"));
    }

    /** Marks the agent online on the socket. A connection that was open before is closed. */
    connected(agent: AgentRecord, socket: WebSocket, version: string) {
        const previous = this.sockets.get(agent.id);
        this.sockets.set(agent.id, socket);
        previous?.close(REPLACED_CLOSE_CODE, "replaced");
        this.store.update(agent, { version, lastSeen: Date.now() });
        AppLogger.info(undefined, { message: `Agent ${agent.name} (${agent.id}) is online` });
        this.pushState();
    }

    /** What the agent has on its disk, as it says on connecting and after every change. */
    setItems(agent: AgentRecord, items: AgentItem[]) {
        this.reported.set(agent.id, items);
        this.queue.reconcile(agent.id, items);
        // A rip that went on while the agent was offline is still a rip: the drive shows it, it can be stopped, and its end is heard.
        for (const { job, drive, titles } of this.queue.ripsOf(agent.id)) {
            if (!this.ripRuns.has(`${agent.id}|${drive}`)) {
                this.ripRuns.set(`${agent.id}|${drive}`, { job, titles });
                this.setRip(agent.id, drive, { state: "ripping", title: titles[0], position: 1, total: titles.length });
            }
        }
        this.pushState();
    }

    setUpdateState(agent: AgentRecord, { state, error }: AgentUpdateStateMessage) {
        this.updates.set(agent.id, { state, error });
        this.pushState();
    }

    setSpace(agent: AgentRecord, usedBytes: number, freeBytes: number) {
        this.spaces.set(agent.id, { usedBytes, freeBytes });
        this.pushState();
    }

    /**
     * The files the agent has for titles that no job of VID has an item for: an item discarded while the agent was offline. They are of no
     * use to VID, and nothing is working on them.
     */
    private leftovers(id: string): AgentItem[] {
        const known = new Set(this.queue.list().flatMap((job) => job.items.map((item) => `${job.id}|${item.title}`)));
        return (this.reported.get(id) ?? []).filter(
            (item) => item.state !== "ripping" && item.state !== "converting" && !known.has(`${item.job}|${item.title}`)
        );
    }

    private tempInfo(id: string): AgentTempInfo | undefined {
        const space = this.spaces.get(id);
        if (!space || !this.sockets.has(id)) {
            return undefined;
        }
        const leftovers = this.leftovers(id);
        return {
            ...space,
            leftovers: {
                count: leftovers.length,
                bytes: leftovers.reduce((sum, item) => sum + (item.sizeBytes ?? 0) + (item.outputBytes ?? 0), 0),
            },
        };
    }

    /** Has the agent delete the files of its leftovers. */
    clearTemp(id: string) {
        this.require(id);
        if (!this.sockets.has(id)) {
            throw notReady("agentOffline", "The agent is offline");
        }
        for (const { job, title } of this.leftovers(id)) {
            this.sendTo(id, { type: "item_remove", job, title });
        }
    }

    setDrives(agent: AgentRecord, drives: AgentDrive[]) {
        this.drives.set(agent.id, drives);
        // A scan belongs to the disc it was made for: a drive that is empty or has another label has lost it.
        const scans = this.scans.get(agent.id);
        for (const [drive, { label }] of scans ?? []) {
            const current = drives.find((d) => d.id === drive);
            if (!current?.hasDisc || current.label !== label) {
                scans?.delete(drive);
                this.identities.get(agent.id)?.delete(drive);
                this.dropPlan(agent.id, drive);
            }
        }
        this.pushState();
    }

    /** Asks an online agent to scan the disc in one of its drives. The result comes back through `setScanResult`. */
    scan(id: string, drive: string) {
        const socket = this.sockets.get(id);
        const current = this.drives.get(id)?.find((d) => d.id === drive);
        if (!socket || !current?.hasDisc) {
            throw notReady("driveNotReady", "The agent is not online or the drive has no disc");
        }
        if (this.scanOf(id, drive)?.state === "scanning") {
            throw invalidState("scanning", "The disc is being scanned already");
        }
        this.freeRip(id, drive);
        this.identities.get(id)?.delete(drive);
        this.dropPlan(id, drive);
        this.setScan(id, drive, current.label, { state: "scanning" });
        const message: AgentScanMessage = { type: "scan", drive };
        socket.send(JSON.stringify(message));
    }

    /** How far a scan has come. Ignored unless a scan of that drive is running. */
    setScanProgress(agent: AgentRecord, drive: string, percent: number, stage: string | undefined) {
        const entry = this.scans.get(agent.id)?.get(drive);
        if (entry?.scan.state === "scanning") {
            this.setScan(agent.id, drive, entry.label, { state: "scanning", percent: Math.min(100, Math.round(percent)), stage });
        }
    }

    /** What the agent found, or why it found nothing. Ignored unless a scan of that drive was asked for. */
    setScanResult(agent: AgentRecord, drive: string, disc: DiscScan | undefined, error: string | undefined) {
        const entry = this.scans.get(agent.id)?.get(drive);
        if (entry?.scan.state !== "scanning") {
            return;
        }
        const scan: DriveScan = disc
            ? { state: "done", disc: classifyTitles(disc) }
            : { state: "failed", error: error || "The scan failed" };
        this.setScan(agent.id, drive, entry.label, scan);
        if (scan.state === "done") {
            void this.identify(agent.id, drive, entry.label, scan.disc);
        }
    }

    /** Looks the disc up again with a text or a TMDB address from the user, or, without one, from what the disc says about itself (as after a scan, plan included). */
    async identifyAgain(id: string, drive: string, query: string | undefined): Promise<void> {
        const entry = this.scans.get(id)?.get(drive);
        if (entry?.scan.state !== "done") {
            throw invalidState("notScanned", "The disc has not been scanned");
        }
        this.freeRip(id, drive);
        const disc = entry.scan.disc;
        if (!query) {
            this.dropPlan(id, drive);
            await this.identify(id, drive, entry.label, disc);
            return;
        }
        await this.identify(id, drive, entry.label, disc, async () => {
            const address = parseTmdbAddress(query);
            return address ? identifyByAddress(disc, address) : identifyByText(disc, query);
        });
    }

    /**
     * The user says who the disc is. A film is planned at once (its feature), a series from the season: the episodes are the lowest ones
     * that are not in the library and not claimed by the plan of another disc. The season is the one asked for, else the label's, else
     * the one the agent worked on last for this series, else 1.
     */
    async choose(id: string, drive: string, tmdbId: number, kind: "movie" | "tv", season: number | undefined): Promise<void> {
        const agent = this.require(id);
        const entry = this.scans.get(id)?.get(drive);
        if (entry?.scan.state !== "done") {
            throw invalidState("notScanned", "The disc has not been scanned");
        }
        this.freeRip(id, drive);
        const disc = entry.scan.disc;
        const identity = this.identities.get(id)?.get(drive);
        const labelSeason = identity?.state === "done" ? identity.season : undefined;
        const last = agent.lastSeries?.tmdbId === tmdbId ? agent.lastSeries : undefined;
        const chosenSeason = kind === "tv" ? (season ?? labelSeason ?? last?.season ?? 1) : undefined;
        let plan: DiscPlan;
        try {
            const known =
                identity?.state === "done" ? identity.matches.find((match) => match.tmdbId === tmdbId && match.kind === kind) : undefined;
            const match = known ?? (await fetchMatch(disc, kind, tmdbId));
            const episodes = chosenSeason === undefined ? [] : await this.seasonEpisodes(tmdbId, chosenSeason);
            plan = buildPlan(disc, match, chosenSeason, episodes, this.taken(id, drive, tmdbId, chosenSeason), labelSeason, this.ownItems(id, drive, tmdbId, chosenSeason));
        } catch (error) {
            AppLogger.warn(undefined, { message: "Could not plan the disc", error });
            throw new AppErrorV2({ code: ErrorCodes.UNREACHABLE, message: "TMDB could not be reached" });
        }
        // The disc may have been taken out, or scanned again, while TMDB was asked.
        if (this.scans.get(id)?.get(drive) !== entry) {
            return;
        }
        this.setPlan(id, drive, plan);
    }

    /**
     * Replaces which titles are ripped and which episode each is, and the languages and the kids' flag. A change of titles makes a series
     * be confirmed again; a change of the rest does not touch the confirmation. The original language is always kept, unless the user has made another language the default.
     */
    updatePlan(id: string, drive: string, change: Pick<DiscPlanParams, "titles" | "audioLanguages" | "defaultAudioLanguage" | "subtitleLanguages" | "kids">) {
        const disc = this.doneDisc(id, drive);
        const plan = this.plans.get(id)?.get(drive);
        if (!disc || !plan || change.titles?.some((title) => !disc.titles.some((t) => t.index === title.index))) {
            throw invalidState("noPlan", "There is no such plan or title");
        }
        const defaultAudioLanguage = change.defaultAudioLanguage ?? plan.defaultAudioLanguage;
        const forced = defaultAudioLanguage ?? plan.match.originalLanguage;
        const audioLanguages = change.audioLanguages ?? plan.audioLanguages;
        const changed: DiscPlan = {
            ...plan,
            defaultAudioLanguage,
            audioLanguages: forced && !audioLanguages.includes(forced) ? [forced, ...audioLanguages] : audioLanguages,
            subtitleLanguages: change.subtitleLanguages ?? plan.subtitleLanguages,
            kids: plan.match.kind === "movie" ? (change.kids ?? plan.kids) : undefined,
        };
        if (!change.titles) {
            this.setPlan(id, drive, changed);
            return;
        }
        this.freeRip(id, drive);
        const withTitles = { ...changed, titles: change.titles };
        const identity = this.identities.get(id)?.get(drive);
        const taken = this.taken(id, drive, plan.match.tmdbId, plan.season);
        this.setPlan(id, drive, {
            ...withTitles,
            warnings: checkPlan(disc, withTitles, identity?.state === "done" ? identity.season : undefined, taken),
            confirmed: plan.match.kind === "movie",
        });
    }

    /** Confirms the plan of a series: its episodes are spoken for (see `taken`), so the plan of the next disc, on any agent, goes on with the ones that are left. */
    confirm(id: string, drive: string) {
        const agent = this.require(id);
        const plan = this.plans.get(id)?.get(drive);
        const episodes = plan?.titles.filter((title) => title.selected).map((title) => title.episode);
        if (
            !plan ||
            plan.match.kind !== "tv" ||
            plan.season === undefined ||
            !episodes?.length ||
            episodes.some((episode) => episode === undefined)
        ) {
            throw invalidState("planIncomplete", "There is no series plan with an episode for every title");
        }
        this.store.update(agent, { lastSeries: { tmdbId: plan.match.tmdbId, title: plan.match.title, season: plan.season } });
        this.setPlan(id, drive, { ...plan, confirmed: true });
    }

    /**
     * Makes the job of the confirmed plan of the disc and asks the agent to rip its titles, one after the other. The job keeps the episodes
     * from now on, whatever happens to the plan or the disc; the files wait on the agent's computer for the conversion.
     */
    rip(id: string, drive: string) {
        const plan = this.plans.get(id)?.get(drive);
        const disc = this.doneDisc(id, drive);
        const titles = plan?.titles.filter((title) => title.selected).map((title) => title.index);
        if (!this.sockets.has(id) || !disc || !plan?.confirmed || !titles?.length) {
            throw notReady("ripNotReady", "The agent is not online or the disc has no confirmed plan");
        }
        this.freeRip(id, drive);
        const job = this.queue.create(id, drive, this.drives.get(id)?.find((d) => d.id === drive)?.label, plan, disc);
        this.startRip(id, drive, job.id, titles);
    }

    /** Tries the failed and canceled items of a job again: see `RipQueue.retryJob`. A title that has to be ripped again needs the same disc in the same drive. */
    retryJob(job: string) {
        const request = this.queue.retryJob(job);
        if (request) {
            this.freeRip(request.agentId, request.drive);
            this.queue.ripAgain(request);
            this.startRip(request.agentId, request.drive, request.job, request.titles);
        }
    }

    discardItem(job: string, title: number) {
        this.queue.discard(job, title);
    }

    /** Puts the new file in the library in place of the old one: see `RipQueue.replace`. */
    replaceItem(job: string, title: number) {
        this.queue.replace(job, title);
    }

    /** Files the new file as another edition of the film: see `RipQueue.addEdition`. */
    addEditionToItem(job: string, title: number, edition: string) {
        this.queue.addEdition(job, title, edition);
    }

    /** Stops the conversion of the item: see `RipQueue.stopConvert`. */
    stopConvertItem(job: string, title: number) {
        this.queue.stopConvert(job, title);
    }

    /** Makes the MP4 of the item again: see `RipQueue.reconvert`. */
    reconvertItem(job: string, title: number) {
        this.queue.reconvert(job, title);
    }

    /** The converted file of an item is here: it is checked and put in the library. The upload of the agent calls it. */
    ingest(job: string, title: number, file: string, subtitles: Array<{ suffix: string; file: string }>): Promise<boolean> {
        return this.queue.ingest(job, title, file, subtitles);
    }

    /** Throws unless the agent has an item of the job that waits for its files. */
    awaitingFile(agent: AgentRecord, job: string, title: number) {
        this.queue.awaitingFile(agent.id, job, title);
    }

    private startRip(id: string, drive: string, job: string, titles: number[]) {
        const socket = this.sockets.get(id);
        if (!socket) {
            throw notReady("agentOffline", "The agent is not online");
        }
        this.ripRuns.set(`${id}|${drive}`, { job, titles });
        this.setRip(id, drive, { state: "ripping", title: titles[0], position: 1, total: titles.length });
        const disc = this.doneDisc(id, drive);
        const needBytes = disc ? titles.reduce((sum, title) => sum + (disc.titles.find((candidate) => candidate.index === title)?.sizeBytes ?? 0), 0) : undefined;
        const message: AgentRipMessage = { type: "rip", drive, job, titles, needBytes };
        socket.send(JSON.stringify(message));
    }

    /** Sends to an online agent; false when it is not. */
    private sendTo(id: string, message: AgentWorkMessage): boolean {
        const socket = this.sockets.get(id);
        socket?.send(JSON.stringify(message));
        return socket !== undefined;
    }

    /** Asks the agent to stop. The rip ends when the agent says that it has. */
    cancelRip(id: string, drive: string) {
        const rip = this.rips.get(id)?.get(drive);
        const socket = this.sockets.get(id);
        if (rip?.state !== "ripping" || !socket) {
            throw invalidState("notRipping", "The disc is not being ripped");
        }
        this.setRip(id, drive, { ...rip, canceling: true });
        const message: AgentRipCancelMessage = { type: "rip_cancel", drive };
        socket.send(JSON.stringify(message));
    }

    /** How far the rip has come. Ignored unless that drive is ripping. */
    setRipProgress(agent: AgentRecord, drive: string, title: number, percent: number | undefined, stage: string | undefined) {
        const rip = this.rips.get(agent.id)?.get(drive);
        const run = this.ripRuns.get(`${agent.id}|${drive}`);
        const position = run ? run.titles.indexOf(title) + 1 : 0;
        if (run && rip?.state === "ripping" && !rip.canceling && position > 0) {
            const rounded = percent === undefined ? undefined : Math.min(100, Math.round(percent));
            const speed = this.queue.ripProgress(agent.id, run.job, title, percent, stage);
            // The time left is for the whole run: this title at this speed, and the titles after it.
            const rest = speed && this.queue.bytesAfter(run.job, run.titles, title) / speed.bytesPerSecond;
            this.setRip(agent.id, drive, {
                ...rip,
                title,
                position,
                percent: rounded,
                stage,
                speed: speed && { bytesPerSecond: speed.bytesPerSecond, remainingSeconds: speed.remainingSeconds + (rest ?? 0) },
            });
        }
    }

    /** A title is saved on the agent's computer. */
    setTitleSaved(agent: AgentRecord, message: AgentRipTitleSavedMessage) {
        this.queue.titleSaved(agent.id, message);
    }

    setConvertProgress(agent: AgentRecord, message: AgentConvertProgressMessage) {
        this.queue.convertProgress(agent.id, message);
    }

    setConvertResult(agent: AgentRecord, message: AgentConvertResultMessage) {
        this.queue.convertResult(agent.id, message);
    }

    /**
     * How the rip ended. Ignored unless that drive is ripping. The items of the job learn it even when the plan has gone with the disc
     * (an eject mid-rip is a failed rip). A rip the user stopped that failed goes back to a confirmed plan.
     */
    setRipResult(agent: AgentRecord, drive: string, files: RippedTitle[] | undefined, error: string | undefined) {
        const rip = this.rips.get(agent.id)?.get(drive);
        const run = this.ripRuns.get(`${agent.id}|${drive}`);
        if (!run) {
            return;
        }
        this.ripRuns.delete(`${agent.id}|${drive}`);
        const canceling = rip?.state === "ripping" && rip.canceling;
        this.queue.ripEnded(agent.id, run.job, run.titles, { files, error, canceled: canceling && !files });
        if (rip?.state !== "ripping") {
            return;
        }
        if (files) {
            this.setRip(agent.id, drive, { state: "done", files });
            // The disc is done: out it comes, ready for the next one. A failed or stopped rip keeps the disc for a retry.
            this.eject(agent.id, drive);
        } else if (canceling) {
            this.rips.get(agent.id)?.delete(drive);
            this.pushState();
        } else {
            AppLogger.warn(undefined, { message: `Rip of ${drive} on agent ${agent.id} failed: ${error}` });
            this.setRip(agent.id, drive, { state: "failed", error: error || "The rip failed" });
        }
    }

    /** Asks an online agent to open the tray of one of its drives. The agent only opens a drive it found itself. */
    eject(id: string, drive: string) {
        const message: AgentEjectMessage = { type: "eject", drive };
        this.sendOnline(id, message);
    }

    /** Asks an online agent to pull the tray of one of its drives in, with the same limit as eject. */
    closeTray(id: string, drive: string) {
        const message: AgentCloseTrayMessage = { type: "close_tray", drive };
        this.sendOnline(id, message);
    }

    /** Ends an online agent as Ctrl+C does. It is not revoked: it links again when it is started. */
    stopAgent(id: string) {
        const message: AgentStopMessage = { type: "stop" };
        this.sendOnline(id, message);
    }

    /** Has an online agent look for a newer build now. The agent answers with its update state. */
    updateNow(id: string) {
        const message: AgentUpdateNowMessage = { type: "update" };
        this.sendOnline(id, message);
    }

    private sendOnline(id: string, message: AgentEjectMessage | AgentCloseTrayMessage | AgentStopMessage | AgentUpdateNowMessage) {
        const socket = this.sockets.get(id);
        if (!socket) {
            throw notReady("agentOffline", "The agent is not online");
        }
        socket.send(JSON.stringify(message));
    }

    disconnected(agent: AgentRecord, socket: WebSocket) {
        if (this.sockets.get(agent.id) !== socket) {
            return;
        }
        this.sockets.delete(agent.id);
        this.drives.delete(agent.id);
        this.spaces.delete(agent.id);
        this.updates.delete(agent.id);
        this.reported.delete(agent.id);
        this.scans.delete(agent.id);
        this.identities.delete(agent.id);
        this.plans.delete(agent.id);
        this.rips.delete(agent.id);
        for (const run of [...this.ripRuns.keys()].filter((run) => run.startsWith(`${agent.id}|`))) {
            this.ripRuns.delete(run);
        }
        this.queue.disconnected(agent.id);
        this.store.update(agent, { lastSeen: Date.now() });
        AppLogger.info(undefined, { message: `Agent ${agent.name} (${agent.id}) is offline` });
        this.pushState();
    }

    /** A token for the HTTP calls of the agent: `<id>.<expiry in seconds>.<signature>`. */
    issueToken(agent: AgentRecord): { token: string; expiresAt: number } {
        const { exp, sig } = signer.sign(agent.id);
        return { token: `${agent.id}.${exp}.${sig}`, expiresAt: exp * 1000 };
    }

    /** The agent the `Authorization: Bearer` header is for. Throws UNAUTHORIZED unless the token is good and the agent is still accepted. */
    authenticate(header: string | undefined): AgentRecord {
        const [id, exp, sig] = header?.match(/^Bearer (.+)$/)?.[1]?.split(".") ?? [];
        const expiry = Number(exp);
        if (!id || !sig || !Number.isInteger(expiry) || !signer.isValid(id, expiry, sig)) {
            throw unauthorized();
        }
        const agent = this.findAccepted(id);
        if (!agent) {
            throw unauthorized();
        }
        return agent;
    }

    private scanOf(id: string, drive: string): DriveScan | undefined {
        return this.scans.get(id)?.get(drive)?.scan;
    }

    private setScan(id: string, drive: string, label: string | undefined, scan: DriveScan) {
        const scans = this.scans.get(id) ?? new Map();
        scans.set(drive, { label, scan });
        this.scans.set(id, scans);
        this.pushState();
    }

    /** Runs the lookup (by default from what the disc says about itself) and keeps the result unless the disc has changed meanwhile. */
    private async identify(
        id: string,
        drive: string,
        label: string | undefined,
        disc: ClassifiedDisc,
        lookup?: () => Promise<DiscIdentity>
    ) {
        if (!tmdbClient.available()) {
            return;
        }
        const title = this.drives.get(id)?.find((d) => d.id === drive)?.title;
        this.setIdentity(id, drive, { state: "searching" });
        let identity: DiscIdentity;
        try {
            identity = await (lookup ? lookup() : identifyDisc(disc, labelTexts(disc, label, title)));
        } catch (error) {
            AppLogger.warn(undefined, { message: "Could not identify the disc", error });
            identity = { state: "failed", error: "TMDB could not be reached" };
        }
        // The disc may have been taken out, or scanned again, while TMDB was asked.
        if (this.scans.get(id)?.get(drive)?.scan.state !== "done" || this.identities.get(id)?.get(drive)?.state !== "searching") {
            return;
        }
        this.setIdentity(id, drive, identity);
        // Who the disc is is not in doubt: the plan is made at once (a series still waits for its confirmation).
        if (identity.state === "done" && identity.sure) {
            const [sure] = identity.matches;
            await this.choose(id, drive, sure.tmdbId, sure.kind, undefined).catch((error) =>
                AppLogger.warn(undefined, { message: "Could not plan the disc", error })
            );
        }
    }

    private doneDisc(id: string, drive: string): ClassifiedDisc | undefined {
        const scan = this.scans.get(id)?.get(drive)?.scan;
        return scan?.state === "done" ? scan.disc : undefined;
    }

    /** The episodes of a season; none when TMDB has no such season. */
    private async seasonEpisodes(tmdbId: number, season: number): Promise<SeasonEpisode[]> {
        try {
            return await tmdbClient.season(tmdbId, season);
        } catch (error) {
            if (axios.isAxiosError(error) && error.response?.status === 404) {
                return [];
            }
            throw error;
        }
    }

    /** Forgets the plan of the disc in the drive. What was ripped of it stays in its job, with the episodes. */
    private dropPlan(id: string, drive: string) {
        this.plans.get(id)?.delete(drive);
        this.rips.get(id)?.delete(drive);
    }

    /**
     * Which episodes of the season the plan of this drive may not take: those of the library, those the jobs have not finished with, and
     * those of the confirmed plans of the other drives (a plan that is confirmed but not ripped yet has no job). For a film (no season) it is
     * the whole film: in the library, or in a job that is not finished.
     */
    private taken(id: string, drive: string, tmdbId: number, season: number | undefined): EpisodeTaken {
        const claimed = new Set<number>();
        const disc = this.discRef(id, drive);
        if (season === undefined) {
            // A film: the whole thing is taken or free.
            const inLibrary = movieService.list().some((item) => item.kind === "movie" && item.tmdbId === tmdbId);
            const claim = this.queue.filmClaimed(tmdbId, disc);
            return () => (inLibrary ? "library" : claim ? "claim" : undefined);
        }
        this.queue.claimed(tmdbId, season, disc).forEach((episode) => claimed.add(episode));
        for (const [agentId, plans] of this.plans) {
            for (const [planDrive, plan] of plans) {
                if (plan.confirmed && plan.match.tmdbId === tmdbId && plan.season === season && !(agentId === id && planDrive === drive)) {
                    plan.titles.forEach((title) => title.selected && title.episode !== undefined && claimed.add(title.episode));
                }
            }
        }
        const inLibrary = new Set(
            movieService
                .list()
                .filter((item) => item.kind === "episode" && item.tmdbId === tmdbId && item.season === season)
                .map((item) => item.episode)
        );
        return (episode) => (episode === undefined ? undefined : inLibrary.has(episode) ? "library" : claimed.has(episode) ? "claim" : undefined);
    }

    private setRip(id: string, drive: string, rip: DriveRip) {
        const rips = this.rips.get(id) ?? new Map();
        rips.set(drive, rip);
        this.rips.set(id, rips);
        this.pushState();
    }

    /** What changes the plan or the disc cannot happen while it is ripped. An earlier rip that ended is forgotten: it was of the old plan. */
    private freeRip(id: string, drive: string) {
        if (this.rips.get(id)?.get(drive)?.state === "ripping") {
            throw invalidState("ripping", "The disc is being ripped");
        }
        this.rips.get(id)?.delete(drive);
    }

    private setPlan(id: string, drive: string, plan: DiscPlan) {
        const plans = this.plans.get(id) ?? new Map();
        plans.set(drive, plan);
        this.plans.set(id, plans);
        this.pushState();
    }

    private setIdentity(id: string, drive: string, identity: DiscIdentity) {
        const identities = this.identities.get(id) ?? new Map();
        identities.set(drive, identity);
        this.identities.set(id, identities);
        this.pushState();
    }

    /** The items this disc's own jobs have for a film or season, by title. */
    private ownItems(id: string, drive: string, tmdbId: number, season: number | undefined) {
        return this.queue.ownItems(this.discRef(id, drive), tmdbId, season);
    }

    /** The disc in a drive for the queue: its label, and its signature once it is scanned. */
    private discRef(id: string, drive: string): DiscRef {
        const disc = this.doneDisc(id, drive);
        return { agentId: id, drive, label: this.drives.get(id)?.find((d) => d.id === drive)?.label, signature: disc ? discSignature(disc) : undefined };
    }

    /** The plan as the page sees it: each title says where this disc's own earlier item of it is. */
    private withExisting(id: string, drive: string, plan: DiscPlan | undefined): DiscPlan | undefined {
        if (!plan) {
            return plan;
        }
        const own = this.ownItems(id, drive, plan.match.tmdbId, plan.season);
        return own.size === 0 ? plan : { ...plan, titles: plan.titles.map((title) => ({ ...title, existing: own.get(title.index)?.state })) };
    }

    private driveInfos(id: string): AgentDriveInfo[] | undefined {
        return this.drives
            .get(id)
            ?.map((drive) => ({
                ...drive,
                scan: this.scanOf(id, drive.id),
                identity: this.identities.get(id)?.get(drive.id),
                plan: this.withExisting(id, drive.id, this.plans.get(id)?.get(drive.id)),
                rip: this.rips.get(id)?.get(drive.id),
            }));
    }

    private require(id: string): AgentRecord {
        const agent = this.store.get(id);
        if (!agent) {
            throw notFound();
        }
        return agent;
    }

    private forgetStalePending() {
        const limit = Date.now() - PENDING_EXPIRY_MS;
        for (const agent of this.store.all().filter((a) => a.status === "pending" && a.lastSeen < limit)) {
            this.store.remove(agent.id);
        }
    }

    private pushState() {
        this.wsManager.broadcastToTopic(AGENTS_TOPIC, { action: "agents_state", success: true, payload: this.state() });
    }
}

export const agentService = new AgentService();
