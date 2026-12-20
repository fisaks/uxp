import { FlashbackRenderMode, FlashbackRenderState, FlashbackRenderWarning, FlashbackSong } from "@pic/common";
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
import { FfmpegRun, FrameImage, RenderPlan, buildRenderPlan } from "./flashback-render-plan";
import { musicPath, outputPath } from "./flashback-files";
import { computeTiming } from "./flashback-timing";
import { vidClient } from "./vid/vid-client";
import { musicSources } from "./music/music-source";
import { flashbackService } from "./flashback.service";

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
    photos: PhotoEntity[];
    hash: string;
    state: FlashbackRenderState;
};

const failure = (code: keyof typeof ErrorCodes, message: string): AppErrorV2 => new AppErrorV2({ code, message });

class FlashbackRenderService {
    private queue: Job[] = [];
    private current: Job | undefined;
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
        const { fb, photos } = await flashbackService.snapshot(userId, id);
        if (photos.length === 0) {
            throw new AppErrorV2({ code: ErrorCodes.INVALID_STATE, message: "There are no photos to make a video of" });
        }
        const state: FlashbackRenderState = { flashbackId: fb.id, mode, state: "queued", percent: 0 };
        const job: Job = { flashbackId: fb.id, userId, username, mode, fb, photos, hash: flashbackService.hashOf(fb, photos, mode), state };
        // A render of the same project and kind that has not started is replaced by this one, which is newer.
        this.queue = this.queue.filter((j) => !(j.flashbackId === fb.id && j.mode === mode));
        this.queue.push(job);
        this.publish(job, state);
        void this.pump();
        return state;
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
            if (/^\d+$/.test(name)) await rm(path.join(root, name), { recursive: true, force: true });
        }
        for (const folder of ["preview", "full", "music"]) {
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
        PicServerWebSocketManager.getInstance().broadcastToUsers([job.userId], { action: "flashback_render", success: true, payload: state });
    }

    private update(job: Job, change: Partial<FlashbackRenderState>): void {
        const next = { ...job.state, ...change };
        if (next.state === job.state.state && Math.floor(next.percent) === Math.floor(job.state.percent) && !change.errorCode && !change.warnings) return;
        this.publish(job, next);
    }

    private async pump(): Promise<void> {
        if (this.current || this.stopped) return;
        const job = this.queue.shift();
        if (!job) return;
        this.current = job;
        try {
            const warnings = await this.run(job);
            this.update(job, { state: "done", percent: 100, ...(warnings.length ? { warnings } : {}) });
        } catch (error) {
            AppLogger.error(undefined, { message: `[Flashback] The ${job.mode} render of ${job.flashbackId} failed`, error });
            const code = (error as { code?: string }).code;
            this.update(job, { state: "failed", errorCode: typeof code === "string" ? code : ErrorCodes.INTERNAL_SERVER_ERROR });
        } finally {
            this.current = undefined;
            void this.pump();
        }
    }

    private async run(job: Job): Promise<FlashbackRenderWarning[]> {
        const { fb, photos, mode } = job;
        const scratch = path.join(picConfig.renderDir, String(job.flashbackId));
        const out = outputPath(job.flashbackId, mode);
        try {
            this.update(job, { state: "preparing", percent: 0 });
            await rm(scratch, { recursive: true, force: true });
            await mkdir(scratch, { recursive: true });
            await mkdir(path.dirname(out), { recursive: true });

            const songs = await this.fetchSongs(fb.songs);
            const timing = computeTiming({ photoCount: photos.length, songSecs: songs.map((s) => s.durationSec), slotSec: fb.slotSec });
            const plan = buildRenderPlan({
                mode,
                outputHeight: fb.outputHeight,
                seed: fb.seed,
                photos: photos.map((p) => ({ portrait: this.isPortrait(p) })),
                timing,
                songs,
                dir: scratch,
                outFile: `${out}.tmp.mp4`,
            });

            const warnings: FlashbackRenderWarning[] = [];
            for (const [i, image] of plan.images.entries()) {
                if (this.stopped) throw failure(ErrorCodes.DISCONNECTED, "The server is stopping");
                if (!(await this.makeFrame(photos[i], image, plan))) warnings.push({ code: "PHOTO_UNREADABLE", photoId: photos[i].id });
                this.update(job, { percent: ((i + 1) / plan.images.length) * PREPARE_SHARE });
            }

            this.update(job, { state: "rendering" });
            const total = plan.chunks.reduce((sum, c) => sum + c.frames, 0) + plan.final.frames * FINAL_WEIGHT;
            let done = 0;
            for (const [i, run] of [...plan.chunks, plan.final].entries()) {
                const weight = i < plan.chunks.length ? 1 : FINAL_WEIGHT;
                const base = done;
                await this.ffmpeg(run, (frame) => this.update(job, { percent: PREPARE_SHARE + ((100 - PREPARE_SHARE) * (base + frame * weight)) / total }));
                done += run.frames * weight;
            }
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
        const title = fb.name?.trim() || (days[0] === days[days.length - 1] ? `Flashback ${days[0]}` : `Flashback ${days[0]} - ${days[days.length - 1]}`);
        const clipId = await vidClient.upload({
            file,
            user: job.username,
            originalName: `${title}.mp4`,
            date: first,
            onPercent: (percent) => this.update(job, { percent }),
        });
        await vidClient.updateClip(clipId, { title, date: first, tags: [FLASHBACK_TAG] });
        // The poster is the middle of the first photo's slot.
        await vidClient.setPoster(clipId, slotSec / 2);
        const old = (await runBackgroundTask(AppDataSource, () => flashbackRepo().findOneBy({ id: job.flashbackId })))?.vidClipId;
        await runBackgroundTask(AppDataSource, () => flashbackRepo().update({ id: job.flashbackId }, { vidClipId: clipId, renderedSettingsHash: job.hash }));
        if (old && old !== clipId) {
            await vidClient.deleteClip(old).catch((error) => {
                // Already gone is fine; anything else leaves one old clip in VID, which the user can delete there.
                if ((error as { code?: string }).code !== ErrorCodes.NOT_FOUND) AppLogger.warn(undefined, { message: `[Flashback] The old clip ${old} could not be deleted in VID`, error });
            });
        }
    }

    private async storeHash(job: Job): Promise<void> {
        await runBackgroundTask(AppDataSource, () => flashbackRepo().update({ id: job.flashbackId }, { previewSettingsHash: job.hash }));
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
            const file = musicPath(song.source, song.id);
            await mkdir(path.dirname(file), { recursive: true });
            await source.fetchToFile(song.id, file);
            const real = await this.probeDuration(file);
            const durationSec = Math.abs(real - song.durationSec) > SONG_LENGTH_TOLERANCE_SEC ? real : song.durationSec;
            result.push({ file, durationSec, gainDb: song.gainDb ?? 0 });
        }
        return result;
    }

    private async probeDuration(file: string): Promise<number> {
        const { stdout } = await execFileAsync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]);
        const sec = Number(stdout.trim());
        if (!(sec > 0)) throw failure(ErrorCodes.UNPROCESSABLE, "A song could not be read");
        return sec;
    }

    /** Writes the picture of a photo for its clip. A photo that cannot be read becomes a gray frame; false then. */
    private async makeFrame(photo: PhotoEntity, image: FrameImage, plan: RenderPlan): Promise<boolean> {
        try {
            const original = path.join(picConfig.mediaRoot ?? "", photo.relPath);
            if (image.portrait) await this.portraitCanvas(original, photo, image);
            else await this.landscapeFrame(original, photo, image, plan.width / plan.height);
            return true;
        } catch (error) {
            AppLogger.warn(undefined, { message: `[Flashback] The photo ${photo.id} could not be read, its frame is gray`, error });
            await sharp({ create: { width: image.maxWidth, height: image.maxHeight, channels: 3, background: "#444444" } }).jpeg().toFile(image.file);
            return false;
        }
    }

    /** The photo cut to the frame's shape, at most the size the motion needs and never enlarged. */
    private async landscapeFrame(original: string, photo: PhotoEntity, image: FrameImage, aspect: number): Promise<void> {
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
            .extract({ left: Math.floor((info.width - w) / 2), top: Math.floor((info.height - h) / 2), width: Math.min(w, info.width), height: Math.min(h, info.height) })
            .jpeg({ quality: 92 })
            .toFile(image.file);
    }

    /** The photo upright on a blurred, darker copy of itself. The canvas is bigger than the frame, the video pans over it. */
    private async portraitCanvas(original: string, photo: PhotoEntity, image: FrameImage): Promise<void> {
        const { data, info } = await (await render(original, photo, image.maxHeight)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
        const foreground = await sharp(data, raw).resize({ width: image.maxWidth, height: image.maxHeight, fit: "inside", withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
        const background = await sharp(data, raw)
            .resize(image.maxWidth, image.maxHeight, { fit: "cover" })
            .blur(Math.max(1, image.maxWidth / 64))
            .modulate({ brightness: 0.5 })
            .jpeg({ quality: 95 })
            .toBuffer();
        await sharp(background)
            .composite([{ input: foreground.data, raw: { width: foreground.info.width, height: foreground.info.height, channels: foreground.info.channels }, left: Math.round((image.maxWidth - foreground.info.width) / 2), top: Math.round((image.maxHeight - foreground.info.height) / 2) }])
            .jpeg({ quality: 90 })
            .toFile(image.file);
    }

    /** Runs ffmpeg at low priority; `onFrame` gets the frame count it reports. */
    private async ffmpeg(run: FfmpegRun, onFrame: (frame: number) => void): Promise<void> {
        if (this.stopped) throw failure(ErrorCodes.DISCONNECTED, "The server is stopping");
        for (const file of run.files) await writeFile(file.path, file.text);
        await new Promise<void>((resolve, reject) => {
            const child = spawn("nice", ["-n", "10", "ffmpeg", ...run.args], { stdio: ["ignore", "pipe", "pipe"] });
            this.child = child;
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
                if (code === 0) resolve();
                else reject(failure(ErrorCodes.INTERNAL_SERVER_ERROR, `ffmpeg stopped with code ${code}: ${errors.trim()}`));
            });
        });
    }
}

export const flashbackRenderService = new FlashbackRenderService();
