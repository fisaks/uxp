import { AppErrorV2, AppLogger, SerializedJsonWriter } from "@uxp/bff-common";
import { ErrorCode, ErrorCodes } from "@uxp/common";
import {
    MovieItem,
    SubtitleCandidate,
    SubtitleSearchResult,
    SubtitleDownload,
    SubtitleDownloadsState,
    SubtitleCue,
    SubtitleEditParams,
    SubtitleLines,
    SubtitleQueueEntry,
    SubtitleQueueResult,
    SubtitleRefusal,
    SubtitleRetimeParams,
    canonicalLanguage,
    toIso639_1,
} from "@vid/common";
import { randomBytes } from "crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "fs/promises";
import path from "path";
import { movieService } from "../movie/movie.service";
import { VideoServerWebSocketManager } from "../ws/VideoServerWebSocketManager";
import { cleanCues, decodeSubtitle, originOf, parseCues, toWebVtt } from "./subtitle-cues";
import { QuotaExhaustedError, OpenSubtitlesClient, SubtitleQuery } from "./opensubtitles-client";
import { pickCandidate, rankCandidates } from "./subtitle-pick";
import { retimingFromPoints } from "./subtitle-retime";
import { SYNCED_SCORE, applyRetiming, findRetiming } from "./subtitle-resync";
import { subtitleConfig } from "./subtitle.config";

const SUBTITLES_TOPIC = "subtitles";
const SAVE_DELAY_MS = 500;
/** A finished download is kept on the list this long: 7 days (604 800 s, 604 800 000 ms). */
const FINISHED_KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** The quota is tried again this long after its reset, so the reset has surely happened: 1 minute (60 000 ms). */
const RESUME_MARGIN_MS = 60 * 1000;

/** A subtitle that ends before this share of the film is not the whole film (one CD of a split release). */
const MIN_COVERAGE = 0.85;

const clock = (totalSeconds: number): string => {
    const s = Math.round(totalSeconds);
    return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
/** The library is scanned for the new files this long after the last one was written: 5 s (5 000 ms). */
const RESCAN_DELAY_MS = 5 * 1000;
/** A cached download is kept this long: 30 days (2 592 000 s, 2 592 000 000 ms). */
const CACHE_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
/** How many lines from each end of a subtitle the sync offers. */
const LINES_AT_EACH_END = 10;
/** The language the others are fitted to when the item has it, since it is the one most files are timed for. */
const PREFERRED_REFERENCE = "eng";

/** A file the user removed from an item as a bad fit. */
type Rejected = { item: string; language: string; fileId: number };

type DownloadsFile = { downloads: SubtitleDownload[]; rejected?: Rejected[] };

const refuse = (reason: SubtitleRefusal, message: string, code: ErrorCode = ErrorCodes.INVALID_STATE) =>
    new AppErrorV2({ code, message, params: { reason } });

/** What the service needs of the library, so that it can be tried without one. */
export type SubtitleLibrary = {
    get(id: string): MovieItem | undefined;
    filePath(id: string): string | undefined;
    subtitlePath(id: string, index: number): string | undefined;
    scan(): Promise<void>;
};

type Deps = {
    client?: Pick<OpenSubtitlesClient, "search" | "download" | "quota">;
    library: SubtitleLibrary;
    file?: string;
    /** Where the downloaded files are kept. */
    cacheDir?: string;
    changed: (state: SubtitleDownloadsState) => void;
};

const ACTIVE = ["queued", "searching", "downloading", "waiting-for-quota"];
const RETRYABLE = ["not-found", "failed", "needs-attention"];

const label = (item: MovieItem): string =>
    item.kind === "episode"
        ? `${item.series} S${String(item.season).padStart(2, "0")}E${String(item.episode).padStart(2, "0")}`
        : item.title;

const query = (item: MovieItem, language: string): SubtitleQuery | undefined => {
    if (item.tmdbId === null) {
        return undefined;
    }
    if (item.kind === "movie") {
        return item.tmdbKind === "movie" ? { kind: "movie", tmdbId: item.tmdbId, language } : undefined;
    }
    return item.season === null || item.episode === null
        ? undefined
        : { kind: "episode", seriesTmdbId: item.tmdbId, season: item.season, episode: item.episode, language };
};

/**
 * Downloads subtitles from OpenSubtitles into the library, one at a time, because the account has a few downloads a day. The queue is
 * kept in a file. Each subtitle is fitted to the video with the help of another language of the same item, and is only saved when it fits.
 */
export class SubtitleDownloadService {
    private downloads: SubtitleDownload[] = [];
    private rejected: Rejected[] = [];
    private remaining?: number;
    private readable = true;
    private running = false;
    private saveTimer?: NodeJS.Timeout;
    private resumeTimer?: NodeJS.Timeout;
    private rescanTimer?: NodeJS.Timeout;
    private readonly writer?: SerializedJsonWriter;

    constructor(private readonly deps: Deps) {
        if (deps.file) {
            this.writer = new SerializedJsonWriter(deps.file, (error) =>
                AppLogger.warn(undefined, { message: "Could not save the subtitle downloads", error })
            );
        }
    }

    /** Reads the queue. A download that was running when VID stopped is queued again. A file that exists and cannot be read is left alone. */
    async load(): Promise<void> {
        if (this.deps.file) {
            try {
                const { downloads, rejected } = JSON.parse(await readFile(this.deps.file, "utf8")) as DownloadsFile;
                this.rejected = rejected ?? [];
                const limit = Date.now() - FINISHED_KEEP_MS;
                this.downloads = (downloads ?? []).filter((d) => ACTIVE.includes(d.state) || d.createdAt > limit);
                for (const download of this.downloads.filter((d) => d.state === "searching" || d.state === "downloading")) {
                    download.state = "queued";
                }
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                    this.readable = false;
                    AppLogger.warn(undefined, { message: "Could not read the subtitle downloads, changes are not saved", error });
                }
            }
        }
        await this.removeOldCache();
        this.wake();
    }

    async flush(): Promise<void> {
        clearTimeout(this.resumeTimer);
        if (!this.saveTimer || !this.writer) {
            return;
        }
        clearTimeout(this.saveTimer);
        this.saveTimer = undefined;
        await this.writer.write({ downloads: this.downloads, rejected: this.rejected } satisfies DownloadsFile);
    }

    state(): SubtitleDownloadsState {
        return { enabled: this.deps.client !== undefined, remaining: this.remaining, downloads: this.downloads };
    }

    /** The candidates of a language for an item. Searching costs no download. */
    async search(itemId: string, language: string): Promise<SubtitleSearchResult> {
        const client = this.requireClient();
        const item = this.requireItem(itemId);
        const request = query(item, language);
        if (!request) {
            throw refuse("noTmdbMatch", "The item has no TMDB match to search with");
        }
        const candidates = await client.search(request);
        const rejected = this.rejectedIds(itemId, language);
        const tried = this.triedScores(itemId, language);
        const ranked = rankCandidates(candidates, item).map((c) => ({
            ...c,
            ...(rejected.has(c.fileId) ? { rejected: true } : {}),
            ...(tried.has(c.fileId) ? { tried: { score: tried.get(c.fileId)! } } : {}),
        }));
        return {
            candidates: ranked,
            bestFileId: pickCandidate(candidates.filter((c) => !rejected.has(c.fileId) && !tried.has(c.fileId)), item)?.fileId,
        };
    }

    /** Queues the entries that can be: one that is refused is reported and the others are queued. */
    queue(entries: SubtitleQueueEntry[]): SubtitleQueueResult {
        this.requireClient();
        const refused: SubtitleQueueResult["refused"] = [];
        let queued = 0;
        for (const entry of entries) {
            const reason = this.refusal(entry);
            if (reason) {
                refused.push({ ...entry, reason });
                continue;
            }
            const item = this.requireItem(entry.item);
            this.downloads.push({
                id: randomBytes(8).toString("hex"),
                item: entry.item,
                label: label(item),
                language: canonicalLanguage(entry.language),
                fileId: entry.fileId,
                state: "queued",
                createdAt: Date.now(),
            });
            queued++;
        }
        if (queued > 0) {
            this.changed();
            this.wake();
        }
        return { queued, refused };
    }

    /** Stops a download that is waiting or running, and takes it off the list. One that is running is let finish its call, and is dropped after it. */
    cancel(id: string) {
        const download = this.require(id);
        this.downloads = this.downloads.filter((d) => d !== download);
        this.changed();
    }

    retry(id: string) {
        const download = this.require(id);
        if (!RETRYABLE.includes(download.state)) {
            throw refuse("notRetryable", "Only a download that failed, was not found or needs attention can be tried again");
        }
        download.state = "queued";
        download.error = undefined;
        download.score = undefined;
        download.stretch = undefined;
        download.offset = undefined;
        this.changed();
        this.wake();
    }

    clearDone() {
        this.downloads = this.downloads.filter((d) => d.state !== "done");
        this.changed();
    }

    /** The first and the last lines of the subtitle of the language, which its timing is judged and fixed by. */
    async lines(itemId: string, language: string): Promise<SubtitleLines> {
        const cues = cleanCues(parseCues(decodeSubtitle(await readFile(this.requireSubtitleFile(itemId, language)))));
        if (cues.length === 0) {
            throw refuse("noSubtitle", "The subtitle has no lines", ErrorCodes.NOT_FOUND);
        }
        return { first: cues.slice(0, LINES_AT_EACH_END), last: cues.slice(-LINES_AT_EACH_END) };
    }

    /** Every line of the subtitle file as it is, so that an edit can name a line by its index. */
    async cues(itemId: string, language: string): Promise<SubtitleCue[]> {
        const text = decodeSubtitle(await readFile(this.requireSubtitleFile(itemId, language)));
        return parseCues(text).map((cue, index) => ({ ...cue, index }));
    }

    /** Changes the text of lines of the subtitle file, all or none. Times and the download note stay. */
    async edit({ item: itemId, language, edits }: SubtitleEditParams) {
        const file = this.requireSubtitleFile(itemId, language);
        const text = decodeSubtitle(await readFile(file));
        const cues = parseCues(text);
        for (const { index, text: newText } of edits) {
            if (index >= cues.length) {
                throw refuse("noSubtitle", `The subtitle has no line ${index}`, ErrorCodes.NOT_FOUND);
            }
            const clean = newText.replace(/\r/g, "").replace(/\n{2,}/g, "\n").trim();
            if (clean === "") {
                throw refuse("badEdit", `Line ${index} would have no text`);
            }
            cues[index].text = clean;
        }
        await this.rewrite(file, toWebVtt(cues, originOf(text)));
        AppLogger.info(undefined, { message: `[Subtitles] ${label(this.requireItem(itemId))} (${language}) ${edits.length} line(s) edited` });
    }

    /** Rewrites the subtitle file with the times moved, and stretched when two lines are given. It can be done again and again, the file is not kept. */
    async retime({ item: itemId, language, firstFrom, firstTo, lastFrom, lastTo }: SubtitleRetimeParams) {
        const file = this.requireSubtitleFile(itemId, language);
        const retiming = retimingFromPoints(
            { from: firstFrom, to: firstTo },
            lastFrom === undefined || lastTo === undefined ? undefined : { from: lastFrom, to: lastTo }
        );
        if (!retiming) {
            throw refuse(
                "badRetime",
                `The two lines do not give a believable change of speed (first ${firstFrom} -> ${firstTo}, last ${lastFrom} -> ${lastTo})`
            );
        }
        const text = decodeSubtitle(await readFile(file));
        await this.rewrite(file, toWebVtt(applyRetiming(parseCues(text), retiming), originOf(text)));
        AppLogger.info(undefined, {
            message: `[Subtitles] ${label(this.requireItem(itemId))} (${language}) retimed: x${retiming.a.toFixed(4)} ${retiming.b >= 0 ? "+" : ""}${retiming.b.toFixed(2)} s`,
        });
    }

    /**
     * Deletes the downloaded subtitle of a language and remembers its file as rejected for the item, so that the next search does not
     * pick it again. A subtitle without the download note (one made by ripping) is refused. The library is scanned again before it returns.
     */
    async remove(itemId: string, language: string) {
        const file = this.requireSubtitleFile(itemId, language);
        const fileId = originOf(decodeSubtitle(await readFile(file)));
        if (fileId === undefined) {
            throw refuse("notDownloaded", "The subtitle was not downloaded, so it is not removed");
        }
        await rm(file);
        const canonical = canonicalLanguage(language);
        if (!this.rejectedIds(itemId, canonical).has(fileId)) {
            this.rejected.push({ item: itemId, language: canonical, fileId });
            this.changed();
        }
        AppLogger.info(undefined, { message: `[Subtitles] ${label(this.requireItem(itemId))} (${canonical}) file ${fileId} removed and rejected` });
        await this.deps.library.scan();
    }

    /** The files of the item that were downloaded and did not fit the video, with the fit they got: the needs-attention entries of the queue. */
    private triedScores(itemId: string, language: string): Map<number, number> {
        const canonical = canonicalLanguage(language);
        return new Map(
            this.downloads
                .filter((d) => d.item === itemId && d.language === canonical && d.state === "needs-attention")
                .flatMap((d) => (d.fileId !== undefined && d.score !== undefined ? [[d.fileId, d.score] as const] : []))
        );
    }

    private rejectedIds(itemId: string, language: string): Set<number> {
        const canonical = canonicalLanguage(language);
        return new Set(this.rejected.filter((r) => r.item === itemId && r.language === canonical).map((r) => r.fileId));
    }

    /** Replaces the file by a rename, so that a half-written file is never scanned. */
    private async rewrite(file: string, vtt: string) {
        const temp = `${file}.part`;
        try {
            await writeFile(temp, vtt, "utf8");
            await rename(temp, file);
        } catch (error) {
            await rm(temp, { force: true });
            throw error;
        }
    }

    private requireSubtitleFile(itemId: string, language: string): string {
        const item = this.requireItem(itemId);
        const wanted = canonicalLanguage(language);
        const subtitle = item.subtitles.find((s) => s.language && canonicalLanguage(s.language) === wanted);
        const file = subtitle && this.deps.library.subtitlePath(itemId, subtitle.index);
        if (!file) {
            throw refuse("noSubtitle", "The item has no subtitle in that language", ErrorCodes.NOT_FOUND);
        }
        return file;
    }

    private require(id: string): SubtitleDownload {
        const download = this.downloads.find((d) => d.id === id);
        if (!download) {
            throw new AppErrorV2({
                code: ErrorCodes.NOT_FOUND,
                message: "There is no such download",
                params: { resource: "subtitleDownload" },
            });
        }
        return download;
    }

    private requireClient() {
        if (!this.deps.client) {
            throw refuse("notConfigured", "There is no OpenSubtitles account", ErrorCodes.NOT_READY);
        }
        return this.deps.client;
    }

    private requireItem(id: string): MovieItem {
        const item = this.deps.library.get(id);
        if (!item) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such item", params: { resource: "item" } });
        }
        return item;
    }

    private refusal(entry: SubtitleQueueEntry): SubtitleRefusal | undefined {
        const item = this.requireItem(entry.item);
        if (!toIso639_1(entry.language)) {
            return "unknownLanguage";
        }
        const language = canonicalLanguage(entry.language);
        if (item.subtitles.some((s) => s.language && canonicalLanguage(s.language) === language)) {
            return "alreadyHas";
        }
        if (this.downloads.some((d) => d.item === entry.item && d.language === language && ACTIVE.includes(d.state))) {
            return "alreadyQueued";
        }
        return query(item, entry.language) ? undefined : "noTmdbMatch";
    }

    /** The subtitle the others are fitted to: English when the item has it, else the first one that names its language. */
    private referenceIndex(item: MovieItem): number | undefined {
        const named = item.subtitles.filter((s) => s.language);
        return (named.find((s) => canonicalLanguage(s.language as string) === PREFERRED_REFERENCE) ?? named[0])?.index;
    }

    /** Starts the worker when there is something for it to do, and sets the timer for the downloads that wait for the quota. */
    private wake() {
        clearTimeout(this.resumeTimer);
        const waiting = this.downloads.filter((d) => d.state === "waiting-for-quota");
        if (waiting.length > 0) {
            const resumesAt = Math.min(...waiting.map((d) => d.resumesAt ?? 0));
            this.resumeTimer = setTimeout(
                () => {
                    for (const download of waiting.filter((d) => this.downloads.includes(d) && d.state === "waiting-for-quota")) {
                        download.state = "queued";
                        download.resumesAt = undefined;
                    }
                    this.changed();
                    this.wake();
                },
                Math.max(resumesAt - Date.now(), 0)
            );
        }
        if (!this.running && this.downloads.some((d) => d.state === "queued")) {
            this.running = true;
            void this.work().finally(() => {
                this.running = false;
            });
        }
    }

    private async work() {
        for (let next = this.downloads.find((d) => d.state === "queued"); next; next = this.downloads.find((d) => d.state === "queued")) {
            const quotaSpent = await this.process(next);
            if (quotaSpent) {
                // The rest of the queue waits for the same reset.
                for (const download of this.downloads.filter((d) => d.state === "queued")) {
                    download.state = "waiting-for-quota";
                    download.resumesAt = quotaSpent.getTime() + RESUME_MARGIN_MS;
                }
                this.changed();
                break;
            }
        }
        this.wake();
    }

    private set(download: SubtitleDownload, change: Partial<SubtitleDownload>) {
        if (this.downloads.includes(download)) {
            Object.assign(download, change);
            this.changed();
        }
    }

    /** Does one download. Returns the reset time when the quota turned out to be spent: the download is then waiting for it. */
    private async process(download: SubtitleDownload): Promise<Date | undefined> {
        try {
            const item = this.deps.library.get(download.item);
            const videoFile = this.deps.library.filePath(download.item);
            const request = item && query(item, download.language);
            if (!item || !videoFile || !request || !this.deps.client) {
                this.set(download, { state: "failed", error: "The item is no longer in the library or has no TMDB match" });
                return undefined;
            }
            if (item.subtitles.some((s) => s.language && canonicalLanguage(s.language) === download.language)) {
                this.set(download, { state: "done", error: undefined });
                return undefined;
            }
            let fileId = download.fileId;
            if (fileId === undefined) {
                this.set(download, { state: "searching" });
                const rejected = this.rejectedIds(download.item, download.language);
                fileId = pickCandidate((await this.deps.client.search(request)).filter((c) => !rejected.has(c.fileId)), item)?.fileId;
                if (fileId === undefined) {
                    this.set(download, { state: "not-found" });
                    return undefined;
                }
                this.set(download, { fileId });
            }
            this.set(download, { state: "downloading" });
            const data = await this.fetch(this.deps.client, fileId);
            const cues = cleanCues(parseCues(decodeSubtitle(data)));
            const lastEnd = cues.at(-1)?.end ?? 0;
            if (item.durationSeconds > 0 && lastEnd < item.durationSeconds * MIN_COVERAGE) {
                AppLogger.info(undefined, {
                    message: `[Subtitles] ${download.label} (${download.language}) file ${fileId}: ends at ${clock(lastEnd)} of ${clock(item.durationSeconds)}, not saved`,
                });
                this.set(download, {
                    state: "needs-attention",
                    error: `The subtitle is incomplete: it ends at ${clock(lastEnd)} of ${clock(item.durationSeconds)}, probably one CD of several`,
                });
                return undefined;
            }
            const reference = await this.referenceCues(item);
            if (!reference) {
                // Nothing to fit it to (a phone upload): saved as it is, and the page says so.
                AppLogger.info(undefined, {
                    message: `[Subtitles] ${download.label} (${download.language}) file ${fileId}: ${cues.length} cues, no subtitle to fit to, saved as it is`,
                });
                await this.writeSubtitle(videoFile, download.language, toWebVtt(cues, fileId));
                this.set(download, { state: "done", error: "Saved without a fit: the item has no other subtitle to fit it to" });
                this.rescanSoon();
                return undefined;
            }
            const retiming = findRetiming(cues, reference);
            if (!retiming) {
                this.set(download, { state: "failed", error: "The subtitle is too short to be fitted" });
                return undefined;
            }
            AppLogger.info(undefined, {
                message: `[Subtitles] ${download.label} (${download.language}) file ${fileId}: ${cues.length} cues, fit ${retiming.score.toFixed(2)} (x${retiming.a.toFixed(4)} ${retiming.b >= 0 ? "+" : ""}${retiming.b.toFixed(2)} s), ${retiming.score < SYNCED_SCORE ? "not saved" : "saved"}`,
            });
            if (retiming.score < SYNCED_SCORE) {
                this.set(download, {
                    state: "needs-attention",
                    score: retiming.score,
                    stretch: retiming.a,
                    offset: retiming.b,
                    error: "The subtitle does not fit the video",
                });
                return undefined;
            }
            await this.writeSubtitle(videoFile, download.language, toWebVtt(applyRetiming(cues, retiming), fileId));
            this.set(download, { state: "done", score: retiming.score, stretch: retiming.a, offset: retiming.b, error: undefined });
            this.rescanSoon();
            return undefined;
        } catch (error) {
            if (error instanceof QuotaExhaustedError) {
                this.remaining = 0;
                this.set(download, { state: "waiting-for-quota", resumesAt: error.resetsAt.getTime() + RESUME_MARGIN_MS });
                return error.resetsAt;
            }
            AppLogger.warn(undefined, { message: `[Subtitles] ${download.label} (${download.language}) failed`, error });
            this.set(download, { state: "failed", error: error instanceof Error ? error.message : String(error) });
            return undefined;
        }
    }

    /** The file from the cache when it was downloaded before, which costs nothing. Else it is downloaded, which spends one of the day's downloads, and kept. */
    private async fetch(client: NonNullable<Deps["client"]>, fileId: number): Promise<Buffer> {
        const cached = this.deps.cacheDir && path.join(this.deps.cacheDir, `${fileId}.sub`);
        if (cached) {
            try {
                return await readFile(cached);
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                    AppLogger.warn(undefined, { message: "[Subtitles] Could not read the cache, downloading again", error });
                }
            }
        }
        const { data, quota } = await client.download(fileId);
        this.remaining = quota.remaining;
        if (cached) {
            try {
                await mkdir(path.dirname(cached), { recursive: true });
                await writeFile(`${cached}.part`, data);
                await rename(`${cached}.part`, cached);
            } catch (error) {
                AppLogger.warn(undefined, { message: "[Subtitles] Could not keep the downloaded file", error });
            }
        }
        return data;
    }

    private async removeOldCache() {
        const dir = this.deps.cacheDir;
        if (!dir) {
            return;
        }
        try {
            for (const name of await readdir(dir)) {
                if (Date.now() - (await stat(path.join(dir, name))).mtimeMs > CACHE_KEEP_MS) {
                    await rm(path.join(dir, name), { force: true });
                }
            }
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                AppLogger.warn(undefined, { message: "[Subtitles] Could not clean the cache", error });
            }
        }
    }

    private async referenceCues(item: MovieItem) {
        const index = this.referenceIndex(item);
        const file = index === undefined ? undefined : this.deps.library.subtitlePath(item.id, index);
        return file ? parseCues(decodeSubtitle(await readFile(file))) : undefined;
    }

    /** Written beside the video as `<name>.<language>.vtt`, by a rename so that a half-written file is never scanned. */
    private async writeSubtitle(videoFile: string, language: string, vtt: string) {
        const stem = videoFile.slice(0, videoFile.length - path.extname(videoFile).length);
        await this.rewrite(`${stem}.${language}.vtt`, vtt);
    }

    private rescanSoon() {
        clearTimeout(this.rescanTimer);
        this.rescanTimer = setTimeout(() => void this.deps.library.scan(), RESCAN_DELAY_MS);
    }

    private changed() {
        this.deps.changed(this.state());
        if (!this.readable) {
            return;
        }
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
    }
}

const { apiKey, username, password, file, cacheDir } = subtitleConfig;
const wsManager = VideoServerWebSocketManager.getInstance();

export const subtitleDownloadService = new SubtitleDownloadService({
    client: apiKey && username && password ? new OpenSubtitlesClient(apiKey, username, password) : undefined,
    library: movieService,
    file,
    cacheDir,
    changed: (state) => wsManager.broadcastToTopic(SUBTITLES_TOPIC, { action: "subtitles_state", success: true, payload: state }),
});

/** Adds the socket to the ones that get `subtitles_state`, and answers with the current state. */
export const subscribeToSubtitles = (socket: Parameters<typeof wsManager.joinTopic>[0]): SubtitleDownloadsState => {
    wsManager.joinTopic(socket, SUBTITLES_TOPIC);
    return subtitleDownloadService.state();
};
