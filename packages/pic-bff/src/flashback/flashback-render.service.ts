import { FlashbackPhotoFraming, FlashbackStyleId, flashbackBackdropFor, FlashbackRenderMode, FlashbackRenderState, FlashbackRenderWarning, FlashbackSong } from "@pic/common";
import { AppErrorV2, AppLogger, runBackgroundTask } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { ChildProcess, execFile, spawn } from "child_process";
import { mkdir, readdir, rename, rm, stat, writeFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { promisify } from "util";
import { FlashbackEntity } from "../db/entities/FlashbackEntity";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { flashbackRepo } from "../db/repositories";
import { render } from "../library/derived-images";
import { shownSize } from "../library/photo-view";
import { AppDataSource } from "../db/typeorm.config";
import { picConfig } from "../pic.config";
import { PicServerWebSocketManager } from "../ws/PicServerWebSocketManager";
import { cardBackgroundPhoto, drawCard } from "./flashback-card";
import { borderPanes, borderWindow, ensureBorderFile } from "./flashback-border";
import { BACKDROP_VERSION, ensureRenderBackdrop } from "./flashback-backdrop";
import { DEFAULT_STYLE, STYLE_LOOKS, cardZooms } from "./flashback-styles";
import { drawCaptionInEllipse, drawCaptionText } from "./flashback-text";
import { FfmpegRun, FrameImage, RenderPlan, buildRenderPlan, videoSize } from "./flashback-render-plan";
import { outputPath } from "./flashback-files";
import { hasTwoOvals, screensOf } from "./flashback-pairs";
import { computeTiming } from "./flashback-timing";
import { vidClient } from "./vid/vid-client";
import { musicSources } from "./music/music-source";
import { musicService } from "./music/music.service";
import { LiveItem, flashbackService } from "./flashback.service";

const execFileAsync = promisify(execFile);

/** A song length from the library may be off by this much (tags of a VBR mp3); more than this and the real length is used. */
const SONG_LENGTH_TOLERANCE_SEC = 0.5;
/** Videos and fetched songs older than this are deleted at the start. */
const KEEP_DAYS = 7;
/** The tag the clip gets in VID. */
const FLASHBACK_TAG = "Flashback";
/** What the share of the progress bar is while the photo frames are made. */
const PREPARE_SHARE = 10;
/** The joining run only copies: its frames count this much of a rendered frame. */
const FINAL_WEIGHT = 0.1;

type Job = {
    flashbackId: number;
    userId: string;
    /** The username of the user who pressed Render: the owner of the clip in VID. */
    username: string;
    mode: FlashbackRenderMode;
    fb: FlashbackEntity;
    /** Photos and cards as the render took them. */
    items: LiveItem[];
    photos: PhotoEntity[];
    /** How the photos are framed (the ones framed the usual way are not in it). */
    framing: Map<number, FlashbackPhotoFraming>;
    hash: string;
    state: FlashbackRenderState;
    /** The user pressed Cancel: a running ffmpeg is killed at once and the render stops at its next step. */
    cancelled?: boolean;
    /** The ffmpeg this render runs right now. */
    child?: ChildProcess;
};

const failure = (code: keyof typeof ErrorCodes, message: string): AppErrorV2 => new AppErrorV2({ code, message });

class FlashbackRenderService {
    private queue: Job[] = [];
    /** The job that holds the turn: a full render stays it while a draft runs in a pause. */
    private current: Job | undefined;
    /** The job doing work right now (the draft in such a pause). */
    private running: Job | undefined;
    private child: ChildProcess | undefined;
    /** The latest state of each render with the user it belongs to: only that user is told. */
    private states = new Map<string, { userId: string; state: FlashbackRenderState }>();
    private stopped = false;

    /** The latest state of each render of the user. Later changes are pushed to all of the user's connections as `flashback_render`. */
    statesOf(userId: string): FlashbackRenderState[] {
        return [...this.states.values()].filter((s) => s.userId === userId).map((s) => s.state);
    }

    /** Takes the project as it is now, queues a render of it and answers at once; the state tells how it goes. */
    async enqueue(userId: string, username: string, id: number | null, mode: FlashbackRenderMode): Promise<FlashbackRenderState> {
        const { fb, items, photos, framing } = await flashbackService.snapshot(userId, id);
        if (photos.length === 0) {
            throw new AppErrorV2({ code: ErrorCodes.INVALID_STATE, message: "There are no photos to make a video of" });
        }
        const state: FlashbackRenderState = { flashbackId: fb.id, mode, state: "queued", percent: 0 };
        const job: Job = { flashbackId: fb.id, userId, username, mode, fb, items, photos, framing, hash: flashbackService.hashOf(fb, items, mode), state };
        // A render of the same project and kind that has not started is replaced by this one, which is newer.
        this.queue = this.queue.filter((j) => !(j.flashbackId === fb.id && j.mode === mode));
        this.queue.push(job);
        this.publish(job, state);
        this.refreshWaiting();
        void this.pump();
        return job.state;
    }

    /**
     * Stops a render of the user: one that waits is dropped at once, one that runs has its ffmpeg killed and its files are removed. Not while the video is being sent to VID: that is nearly done.
     */
    cancel(userId: string, flashbackId: number, mode: FlashbackRenderMode): FlashbackRenderState {
        const same = (j: Job | undefined): j is Job => !!j && j.userId === userId && j.flashbackId === flashbackId && j.mode === mode;
        const waiting = this.queue.find(same);
        if (waiting) {
            this.queue = this.queue.filter((j) => j !== waiting);
            this.refreshWaiting();
            const state: FlashbackRenderState = { ...waiting.state, state: "cancelled", percent: 0 };
            this.publish(waiting, state);
            return state;
        }
        const job = [this.running, this.current].find(same);
        if (!job) throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "No render of this kind is waiting or running" });
        if (job.state.state === "uploading") {
            throw new AppErrorV2({ code: ErrorCodes.INVALID_STATE, message: "The video is already being sent to Video" });
        }
        job.cancelled = true;
        job.child?.kill("SIGKILL");
        const state: FlashbackRenderState = { ...job.state, cancelling: true };
        this.publish(job, state);
        return state;
    }

    private checkCancelled(job: Job): void {
        if (job.cancelled) throw failure(ErrorCodes.INVALID_STATE, "Cancelled");
    }

    /** Kills the running ffmpeg (the server is stopping); the scratch folder goes at the next start. */
    stop(): void {
        this.stopped = true;
        this.queue = [];
        this.child?.kill("SIGKILL");
    }

    /** At the start: nothing is running, so every scratch folder is left over; old videos and songs go too. */
    async sweep(): Promise<void> {
        const root = picConfig.renderDir;
        const limit = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
        for (const name of await readdir(root).catch(() => [] as string[])) {
            if (/^\d+-(draft|full)$/.test(name)) await rm(path.join(root, name), { recursive: true, force: true });
        }
        // A backdrop whose drawing was stopped (a cancel, a server stop) leaves its temporary files; files of an older look are never used again.
        const backdrops = path.join(root, "backdrops");
        for (const name of await readdir(backdrops).catch(() => [] as string[])) {
            if (name.includes(".tmp") || !name.startsWith(`v${BACKDROP_VERSION}-`)) await rm(path.join(backdrops, name), { force: true });
        }
        // The picker's preview pictures are small and drawn again when asked for.
        for (const folder of ["preview", "full", "music", "cards", "border-previews", "backdrop-previews"]) {
            const dir = path.join(root, folder);
            for (const name of await readdir(dir).catch(() => [] as string[])) {
                const file = path.join(dir, name);
                const info = await stat(file).catch(() => undefined);
                if (info && info.mtimeMs < limit) await rm(file, { force: true });
            }
        }
    }

    private publish(job: Job, state: FlashbackRenderState): void {
        job.state = state;
        this.states.set(`${job.flashbackId}/${job.mode}`, { userId: job.userId, state });
        PicServerWebSocketManager.getInstance().broadcastToUsers([job.userId], {
            action: "flashback_render",
            success: true,
            payload: state,
        });
    }

    private update(job: Job, change: Partial<FlashbackRenderState>): void {
        const next = { ...job.state, ...change };
        if (
            next.state === job.state.state &&
            Math.floor(next.percent) === Math.floor(job.state.percent) &&
            !change.errorCode &&
            !change.warnings
        )
            return;
        this.publish(job, next);
    }

    private async pump(): Promise<void> {
        if (this.current || this.stopped) return;
        const job = this.queue.shift();
        if (!job) return;
        this.current = job;
        this.refreshWaiting();
        try {
            await this.execute(job);
        } finally {
            this.current = undefined;
            void this.pump();
        }
    }

    /** Runs one render and publishes how it ended. Never throws. */
    private async execute(job: Job): Promise<void> {
        const before = this.running;
        this.running = job;
        try {
            const warnings = await this.run(job);
            this.update(job, { state: "done", percent: 100, ...(warnings.length ? { warnings } : {}) });
        } catch (error) {
            if (job.cancelled) {
                this.publish(job, { ...job.state, state: "cancelled", percent: 0, cancelling: false });
                return;
            }
            AppLogger.error(undefined, { message: `[Flashback] The ${job.mode} render of ${job.flashbackId} failed`, error });
            const code = (error as { code?: string }).code;
            this.update(job, { state: "failed", errorCode: typeof code === "string" ? code : ErrorCodes.INTERNAL_SERVER_ERROR });
        } finally {
            this.running = before;
            this.refreshWaiting();
        }
    }

    /**
     * A full render calls this between its steps (a photo, a chunk): drafts that wait (about 10 s each) go first, so a preview does not wait
     * minutes behind a long render. Nothing is stopped; the full render goes on from the next step.
     */
    private async letDraftsGo(job: Job): Promise<void> {
        if (job.mode !== "full") return;
        for (let draft = this.takeDraft(); draft && !this.stopped; draft = this.takeDraft()) await this.execute(draft);
        this.checkCancelled(job);
    }

    private takeDraft(): Job | undefined {
        const index = this.queue.findIndex((j) => j.mode === "draft");
        const draft = index === -1 ? undefined : this.queue.splice(index, 1)[0];
        this.refreshWaiting();
        return draft;
    }

    /**
     * Tells each waiting render its place: the renders that run before it. A preview goes before the full renders, so it only counts other
     * previews, and while a full render holds the turn it waits for the end of that render's step (`afterStep`).
     */
    private refreshWaiting(): void {
        const holder = this.current;
        const drafts = this.queue.filter((j) => j.mode === "draft");
        this.queue.forEach((job, index) => {
            let ahead: number;
            let afterStep = false;
            if (job.mode === "draft") {
                // A draft that holds the turn, or one running in a pause of a full render, is ahead of this one.
                ahead = (holder?.mode === "draft" ? 1 : 0) + (this.running && this.running !== holder ? 1 : 0) + drafts.indexOf(job);
                afterStep = holder?.mode === "full" && this.running === holder;
            } else {
                ahead =
                    (holder ? 1 : 0) +
                    (this.running && this.running !== holder ? 1 : 0) +
                    drafts.length +
                    this.queue.slice(0, index).filter((j) => j.mode === "full").length;
            }
            if (job.state.state === "queued" && (job.state.ahead !== ahead || !!job.state.afterStep !== afterStep)) {
                this.publish(job, { ...job.state, ahead, afterStep });
            }
        });
    }

    private async run(job: Job): Promise<FlashbackRenderWarning[]> {
        const { fb, items, photos, mode, framing } = job;
        // One folder per render: a draft that runs in a pause of a full render of the same project must not touch its chunks.
        const scratch = path.join(picConfig.renderDir, `${job.flashbackId}-${mode}`);
        const out = outputPath(job.flashbackId, mode);
        try {
            this.update(job, { state: "preparing", percent: 0 });
            await rm(scratch, { recursive: true, force: true });
            await mkdir(scratch, { recursive: true });
            await mkdir(path.dirname(out), { recursive: true });

            const songs = await this.fetchSongs(fb.songs);
            const timing = computeTiming({ photoCount: screensOf(items, fb.border).length, songSecs: songs.map((s) => s.durationSec), slotSec: fb.slotSec });
            // With a frame the clips are made at the size of its window; the frame picture is drawn once per size and kept.
            const { width: videoW, height: videoH } = videoSize(mode, fb.outputHeight);
            // A backdrop (only with a frame) is drawn the first time it is used at this size: a loop can take a minute or more. Its ffmpeg can be killed like a render's.
            const used = flashbackBackdropFor(fb.border, fb.backdrop);
            const drawStart = Date.now();
            const backdrop = fb.border && used ? await ensureRenderBackdrop(used, fb.border, videoW, videoH, (child) => this.track(job, child)) : undefined;
            const drawSec = (Date.now() - drawStart) / 1000;
            // Cached files make this fast; a long time means the files were drawn now (the first use of this effect at this size).
            if (used && drawSec > 3) AppLogger.warn(undefined, { message: `[Flashback] The files for the ${used.id} effect at ${videoW}x${videoH} were drawn for the first time, ${drawSec.toFixed(0)} s` });
            this.checkCancelled(job);
            const border = fb.border ? { window: borderWindow(fb.border, videoW, videoH), file: backdrop?.frame ?? (await ensureBorderFile(fb.border, videoW, videoH)), panes: hasTwoOvals(fb.border) ? borderPanes(fb.border, videoW, videoH) : undefined } : undefined;
            const plan = buildRenderPlan({
                mode,
                outputHeight: fb.outputHeight,
                seed: fb.seed,
                items: items.map((i) => (i.card ? { portrait: false, card: { zoom: cardZooms(fb.style) } } : { portrait: this.isPortrait(i.photo!), fit: !!framing.get(i.photo!.id)?.fit, caption: i.caption ? { position: i.caption.position } : undefined })),
                timing,
                songs,
                dir: scratch,
                outFile: `${out}.tmp.mp4`,
                border,
                backdrop: backdrop?.backdrop,
            });

            const warnings: FlashbackRenderWarning[] = [];
            for (const [i, image] of plan.images.entries()) {
                if (this.stopped) throw failure(ErrorCodes.DISCONNECTED, "The server is stopping");
                await this.letDraftsGo(job);
                this.checkCancelled(job);
                const item = items[i];
                if (item.card) await this.makeCardFrame(item, items, i, image, fb.style);
                else if (!(await this.makeFrame(item.photo!, image, plan, framing.get(item.photo!.id)))) warnings.push({ code: "PHOTO_UNREADABLE", photoId: item.photo!.id });
                this.update(job, { percent: ((i + 1) / plan.images.length) * PREPARE_SHARE });
            }

            // The text over photos: one transparent picture each, at the size of the video, in the look of the Flashback's style.
            const look = STYLE_LOOKS[fb.style ?? DEFAULT_STYLE].text;
            for (const c of plan.captions) {
                this.checkCancelled(job);
                const text = items[c.index].caption!.text;
                if (c.placed) await writeFile(c.file, await drawCaptionInEllipse(plan.itemWidth, plan.itemHeight, text, look, c.position));
                else await writeFile(c.file, (await drawCaptionText(plan.itemWidth, plan.itemHeight, text, look, c.position)).input);
            }

            this.update(job, { state: "rendering" });
            const total = plan.chunks.reduce((sum, c) => sum + c.frames, 0) + plan.final.frames * FINAL_WEIGHT;
            let done = 0;
            for (const [i, run] of [...plan.chunks, plan.final].entries()) {
                const weight = i < plan.chunks.length ? 1 : FINAL_WEIGHT;
                await this.letDraftsGo(job);
                this.checkCancelled(job);
                const base = done;
                await this.ffmpeg(job, run, (frame) =>
                    this.update(job, { percent: PREPARE_SHARE + ((100 - PREPARE_SHARE) * (base + frame * weight)) / total })
                );
                done += run.frames * weight;
            }
            this.checkCancelled(job);
            await rename(`${out}.tmp.mp4`, out);
            if (mode === "full") await this.upload(job, out, timing.slotSec);
            else await this.storeHash(job);
            return warnings;
        } finally {
            await rm(scratch, { recursive: true, force: true }).catch(() => undefined);
            await rm(`${out}.tmp.mp4`, { force: true }).catch(() => undefined);
            // The full video is only kept until it is in VID (also when that failed: there is no retry, the user renders again).
            if (mode === "full") await rm(out, { force: true }).catch(() => undefined);
        }
    }

    /**
     * Sends the full video to VID Home videos as the user, names it, and keeps the link. The clip of an earlier render is deleted only
     * when the new one is in (VID keeps it in its trash for 30 days).
     */
    private async upload(job: Job, file: string, slotSec: number): Promise<void> {
        const { fb, photos } = job;
        this.update(job, { state: "uploading", percent: 0 });
        const days = photos.map((p) => p.takenAt.toISODate()!).sort();
        const first = photos[0].takenAt.toISODate()!;
        const title =
            fb.name?.trim() ||
            (days[0] === days[days.length - 1] ? `Flashback ${days[0]}` : `Flashback ${days[0]} - ${days[days.length - 1]}`);
        const clipId = await vidClient.upload({
            file,
            user: job.username,
            originalName: `${title}.mp4`,
            date: first,
            onPercent: (percent) => this.update(job, { percent }),
        });
        try {
            await vidClient.updateClip(clipId, { title, date: first, tags: [FLASHBACK_TAG] });
            // The poster is the middle of the first photo's slot.
            await vidClient.setPoster(clipId, slotSec / 2);
        } catch (error) {
            // The render has no link to the clip yet: without this it would stay in VID unnamed and unknown to the project.
            await vidClient.deleteClip(clipId).catch(() => undefined);
            throw error;
        }
        const old = (await runBackgroundTask(AppDataSource, () => flashbackRepo().findOneBy({ id: job.flashbackId })))?.vidClipId;
        await runBackgroundTask(AppDataSource, () =>
            flashbackRepo().update({ id: job.flashbackId }, { vidClipId: clipId, renderedSettingsHash: job.hash })
        );
        if (old && old !== clipId) {
            await vidClient.deleteClip(old).catch((error) => {
                // Already gone is fine; anything else leaves one old clip in VID, which the user can delete there.
                if ((error as { code?: string }).code !== ErrorCodes.NOT_FOUND)
                    AppLogger.warn(undefined, { message: `[Flashback] The old clip ${old} could not be deleted in VID`, error });
            });
        }
    }

    private async storeHash(job: Job): Promise<void> {
        await runBackgroundTask(AppDataSource, () =>
            flashbackRepo().update(
                { id: job.flashbackId },
                {
                    previewSettingsHash: job.hash,
                    // The project as the render took it (the job holds a copy), not as it is when the render ends.
                    previewSnapshot: flashbackService.previewSnapshotOf(job.fb, job.items),
                }
            )
        );
    }

    private isPortrait(photo: PhotoEntity): boolean {
        const { width, height } = shownSize(photo);
        return width !== null && height !== null && height > width;
    }

    /** Fetches the songs and reads their real length. When a stored length is off by more than the tolerance the real one is used, or "ends together" would not hold. */
    private async fetchSongs(songs: FlashbackSong[]): Promise<{ file: string; durationSec: number; gainDb: number }[]> {
        const result: { file: string; durationSec: number; gainDb: number }[] = [];
        for (const song of songs) {
            const source = musicSources.get(song.source);
            await source.get(song.id);
            const { file, gainDb } = await musicService.ensureFile(song.source, song.id);
            const real = await this.probeDuration(file);
            const durationSec = Math.abs(real - song.durationSec) > SONG_LENGTH_TOLERANCE_SEC ? real : song.durationSec;
            result.push({ file, durationSec, gainDb: song.gainDb ?? gainDb ?? 0 });
        }
        return result;
    }

    private async probeDuration(file: string): Promise<number> {
        const { stdout } = await execFileAsync("ffprobe", [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            file,
        ]);
        const sec = Number(stdout.trim());
        if (!(sec > 0)) throw failure(ErrorCodes.UNPROCESSABLE, "A song could not be read");
        return sec;
    }

    /** Writes the picture of a card for its clip: drawn at the size the clip needs. A photo behind it that cannot be read is left out (the card is black then). */
    private async makeCardFrame(item: LiveItem, items: LiveItem[], index: number, image: FrameImage, style: FlashbackStyleId | null): Promise<void> {
        const background = cardBackgroundPhoto(items, index);
        const draw = (photo: PhotoEntity | null) => drawCard(item.card!, style, image.maxWidth, photo, image.maxWidth / image.maxHeight);
        const picture = await draw(background).catch((error) => {
            AppLogger.warn(undefined, { message: `[Flashback] The photo behind card ${item.id} could not be read, the card is black`, error });
            return draw(null);
        });
        await writeFile(image.file, picture);
    }

    /** Writes the picture of a photo for its clip. A photo that cannot be read becomes a gray frame; false then. */
    private async makeFrame(photo: PhotoEntity, image: FrameImage, plan: RenderPlan, framing: FlashbackPhotoFraming | undefined): Promise<boolean> {
        try {
            const original = path.join(picConfig.mediaRoot ?? "", photo.relPath);
            if (image.portrait) await this.portraitCanvas(original, photo, image, image.maxHeight);
            else if (image.fit) await this.portraitCanvas(original, photo, image, Math.max(image.maxWidth, image.maxHeight));
            else await this.landscapeFrame(original, photo, image, plan.itemWidth / plan.itemHeight, framing);
            return true;
        } catch (error) {
            AppLogger.warn(undefined, { message: `[Flashback] The photo ${photo.id} could not be read, its frame is gray`, error });
            await sharp({ create: { width: image.maxWidth, height: image.maxHeight, channels: 3, background: "#444444" } })
                .jpeg()
                .toFile(image.file);
            return false;
        }
    }

    /** The photo cut to the frame's shape, at most the size the motion needs and never enlarged. */
    private async landscapeFrame(original: string, photo: PhotoEntity, image: FrameImage, aspect: number, framing: FlashbackPhotoFraming | undefined): Promise<void> {
        const { width, height } = shownSize(photo);
        const cover = (w: number, h: number) => (w / h > aspect ? { w: h * aspect, h } : { w, h: w / aspect });
        let long = Math.max(image.maxWidth, image.maxHeight);
        if (width && height) {
            const crop = cover(width, height);
            long = Math.ceil(Math.max(width, height) * Math.min(1, image.maxWidth / crop.w));
        }
        const { data, info } = await (await render(original, photo, long)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        const crop = cover(info.width, info.height);
        const w = Math.max(2, Math.floor(crop.w / 2) * 2);
        const h = Math.max(2, Math.floor(crop.h / 2) * 2);
        await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
            .extract({
                // Centred on the focus point (the middle without one), never outside the photo.
                left: Math.min(Math.max(0, info.width - w), Math.max(0, Math.round((framing?.focusX ?? 0.5) * info.width - w / 2))),
                top: Math.min(Math.max(0, info.height - h), Math.max(0, Math.round((framing?.focusY ?? 0.5) * info.height - h / 2))),
                width: Math.min(w, info.width),
                height: Math.min(h, info.height),
            })
            .jpeg({ quality: 92 })
            .toFile(image.file);
    }

    /**
     * The photo upright on a blurred, darker copy of itself. The canvas is bigger than the frame, the video pans over it.
     * Also a landscape photo shown whole ("Fit"). `long` is the long side the photo is read at.
     */
    private async portraitCanvas(original: string, photo: PhotoEntity, image: FrameImage, long: number): Promise<void> {
        const { data, info } = await (await render(original, photo, long))
            .removeAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
        const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
        const foreground = await sharp(data, raw)
            .resize({ width: image.maxWidth, height: image.maxHeight, fit: "inside", withoutEnlargement: true })
            .toBuffer({ resolveWithObject: true });
        const background = await sharp(data, raw)
            .resize(image.maxWidth, image.maxHeight, { fit: "cover" })
            .blur(Math.max(1, image.maxWidth / 64))
            .modulate({ brightness: 0.5 })
            .jpeg({ quality: 95 })
            .toBuffer();
        await sharp(background)
            .composite([
                {
                    input: foreground.data,
                    raw: { width: foreground.info.width, height: foreground.info.height, channels: foreground.info.channels },
                    left: Math.round((image.maxWidth - foreground.info.width) / 2),
                    top: Math.round((image.maxHeight - foreground.info.height) / 2),
                },
            ])
            .jpeg({ quality: 90 })
            .toFile(image.file);
    }

    /** Makes an ffmpeg the render started known to Cancel and to a server stop, until it ends. */
    private track(job: Job, child: ChildProcess): void {
        if (job.cancelled || this.stopped) child.kill("SIGKILL");
        this.child = child;
        job.child = child;
        child.on("close", () => {
            if (this.child === child) this.child = undefined;
            if (job.child === child) job.child = undefined;
        });
    }

    /** Runs ffmpeg at low priority; `onFrame` gets the frame count it reports. */
    private async ffmpeg(job: Job, run: FfmpegRun, onFrame: (frame: number) => void): Promise<void> {
        if (this.stopped) throw failure(ErrorCodes.DISCONNECTED, "The server is stopping");
        for (const file of run.files) await writeFile(file.path, file.text);
        this.checkCancelled(job);
        await new Promise<void>((resolve, reject) => {
            const child = spawn("nice", ["-n", "10", "ffmpeg", ...run.args], { stdio: ["ignore", "pipe", "pipe"] });
            this.child = child;
            job.child = child;
            let errors = "";
            child.stderr.on("data", (chunk: Buffer) => (errors = (errors + chunk.toString()).slice(-2000)));
            let pending = "";
            child.stdout.on("data", (chunk: Buffer) => {
                pending += chunk.toString();
                const lines = pending.split("\n");
                pending = lines.pop() ?? "";
                for (const line of lines) {
                    const match = /^frame=(\d+)/.exec(line);
                    if (match) onFrame(Number(match[1]));
                }
            });
            child.on("error", reject);
            child.on("close", (code) => {
                this.child = undefined;
                job.child = undefined;
                if (job.cancelled) reject(failure(ErrorCodes.INVALID_STATE, "Cancelled"));
                else if (code === 0) resolve();
                else reject(failure(ErrorCodes.INTERNAL_SERVER_ERROR, `ffmpeg stopped with code ${code}: ${errors.trim()}`));
            });
        });
    }
}

export const flashbackRenderService = new FlashbackRenderService();
