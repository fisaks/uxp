import {
    AddFlashbackPhotosRequest,
    AddFlashbackPhotosResult,
    FlashbackDetail,
    FlashbackPreviewInfo,
    FlashbackRenderMode,
    FlashbackSettingsRequest,
    FlashbackSong,
    FlashbackSongQuery,
    FlashbackSummary,
    FlashbackVideoInfo,
} from "@pic/common";
import { AppErrorV2, AppLogger } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { randomInt } from "crypto";
import { In } from "typeorm";
import { FlashbackEntity } from "../db/entities/FlashbackEntity";
import { FlashbackPhotoEntity } from "../db/entities/FlashbackPhotoEntity";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { flashbackPhotoRepo, flashbackRepo, photoRepo } from "../db/repositories";
import { toTimelinePhoto } from "../library/photo-view";
import { fileExists, outputPath, removeOutputs } from "./flashback-files";
import { settingsHash } from "./flashback-hash";
import { computeTiming } from "./flashback-timing";
import { vidClient } from "./vid/vid-client";

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such Flashback", params: { resource: "flashback" } });

const newSeed = (): number => randomInt(0, 2 ** 32);

const songKey = (s: FlashbackSongQuery) => `${s.source}\u0000${s.id}`;

class FlashbackService {
    /** The user's open project; made empty on the first call (and after the last one was saved). */
    private async getOpen(userId: string): Promise<FlashbackEntity> {
        const open = await flashbackRepo().findOne({ where: { createdBy: userId, status: "open" }, order: { id: "ASC" } });
        if (open) return open;
        return flashbackRepo().save(new FlashbackEntity({ createdBy: userId, status: "open", name: null, slotSec: null, seed: newSeed(), songs: [], outputHeight: 1080 }));
    }

    private async findOwn(userId: string, id: number): Promise<FlashbackEntity> {
        const fb = await flashbackRepo().findOneBy({ id, createdBy: userId });
        if (!fb) throw notFound();
        return fb;
    }

    private async touch(id: number): Promise<void> {
        await flashbackRepo().query("UPDATE `flashbacks` SET `updatedAt` = CURRENT_TIMESTAMP WHERE `id` = ?", [id]);
    }

    /** The photos of a project in order, without the ones in the trash. */
    private async livePhotos(flashbackId: number): Promise<PhotoEntity[]> {
        return photoRepo()
            .createQueryBuilder("p")
            .innerJoin(FlashbackPhotoEntity, "fp", "fp.photoId = p.id AND fp.flashbackId = :flashbackId", { flashbackId })
            .orderBy("fp.position", "ASC")
            .getMany();
    }

    private async detail(fb: FlashbackEntity): Promise<FlashbackDetail> {
        const photos = await this.livePhotos(fb.id);
        const total = await flashbackPhotoRepo().countBy({ flashbackId: fb.id });
        const timing = computeTiming({ photoCount: photos.length, songSecs: fb.songs.map((s) => s.durationSec), slotSec: fb.slotSec });
        const video = await this.videoInfo(fb, photos);
        return {
            id: fb.id,
            name: fb.name,
            status: fb.status,
            slotSec: fb.slotSec,
            seed: fb.seed,
            outputHeight: fb.outputHeight,
            vidClipId: video?.clipId ?? null,
            video,
            photos: photos.map(toTimelinePhoto),
            trashedCount: total - photos.length,
            songs: fb.songs,
            timing,
            preview: await this.previewInfo(fb, photos),
        };
    }

    /** What a render of the project would be made from now. */
    hashOf(fb: FlashbackEntity, photos: PhotoEntity[], mode: FlashbackRenderMode): string {
        return settingsHash({ mode, photos: photos.map((p) => ({ id: p.id, version: toTimelinePhoto(p).sha256 })), songs: fb.songs, slotSec: fb.slotSec, seed: fb.seed, outputHeight: fb.outputHeight });
    }

    /**
     * The clip of the last render. VID is asked whether it still exists: gone (NOT_FOUND) clears the link, so the page shows "removed in VID";
     * VID not reachable keeps the link as stored (`checked: false`), this call never fails because of it.
     */
    private async videoInfo(fb: FlashbackEntity, photos: PhotoEntity[]): Promise<FlashbackVideoInfo | null> {
        if (!fb.vidClipId) return null;
        let checked = true;
        try {
            await vidClient.getClip(fb.vidClipId);
        } catch (error) {
            if ((error as { code?: string }).code === ErrorCodes.NOT_FOUND) {
                await flashbackRepo().update({ id: fb.id }, { vidClipId: null, renderedSettingsHash: null });
                return null;
            }
            AppLogger.warn(undefined, { message: `[Flashback] VID could not be asked about the clip of ${fb.id}`, error });
            checked = false;
        }
        return { clipId: fb.vidClipId, outOfDate: fb.renderedSettingsHash !== this.hashOf(fb, photos, "full"), checked };
    }

    private async previewInfo(fb: FlashbackEntity, photos: PhotoEntity[]): Promise<FlashbackPreviewInfo> {
        const available = fb.previewSettingsHash !== null && (await fileExists(outputPath(fb.id, "draft")));
        return { available, outOfDate: available && fb.previewSettingsHash !== this.hashOf(fb, photos, "draft") };
    }

    /** The project (the user's workbench when `id` is null) and its photos as they are now, for a render. */
    async snapshot(userId: string, id: number | null): Promise<{ fb: FlashbackEntity; photos: PhotoEntity[] }> {
        const fb = id === null ? await this.getOpen(userId) : await this.findOwn(userId, id);
        return { fb, photos: await this.livePhotos(fb.id) };
    }

    async getWorkbench(userId: string): Promise<FlashbackDetail> {
        return this.detail(await this.getOpen(userId));
    }

    async getFlashback(userId: string, id: number): Promise<FlashbackDetail> {
        return this.detail(await this.findOwn(userId, id));
    }

    /** Appends photos at the end of the workbench, in the order given; the ones already in the project are left where they are. Unknown and trashed photos are skipped. */
    async addPhotos(userId: string, req: AddFlashbackPhotosRequest): Promise<AddFlashbackPhotosResult> {
        const fb = await this.getOpen(userId);
        const found = new Map((await photoRepo().find({ where: { id: In(req.photoIds) } })).map((p) => [p.id, p]));
        const photos = req.photoIds.filter((id) => found.has(id));
        const skipped = req.photoIds.length - photos.length;
        const rows = await flashbackPhotoRepo().find({ select: { photoId: true, position: true }, where: { flashbackId: fb.id } });
        const there = new Set(rows.map((r) => r.photoId));
        const fresh = photos.filter((id) => !there.has(id));
        const nextPosition = rows.reduce((max, r) => Math.max(max, r.position + 1), 0);
        if (fresh.length) {
            await flashbackPhotoRepo().insert(fresh.map((photoId, i) => ({ flashbackId: fb.id, photoId, position: nextPosition + i })));
            await this.touch(fb.id);
        }
        return { added: fresh.length, skipped, alreadyThere: photos.length - fresh.length, addedPhotoIds: fresh };
    }

    async removePhoto(userId: string, photoId: number): Promise<void> {
        const fb = await this.getOpen(userId);
        await flashbackPhotoRepo().delete({ flashbackId: fb.id, photoId });
        await this.touch(fb.id);
    }

    /** Sets the order of the photos. The list must be exactly the photos in the project (the ones in the trash keep to the end). */
    async setPhotoOrder(userId: string, photoIds: number[]): Promise<void> {
        const fb = await this.getOpen(userId);
        const live = new Set((await this.livePhotos(fb.id)).map((p) => p.id));
        if (live.size !== photoIds.length || photoIds.some((id) => !live.has(id))) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The photo list changed, reload and try again" });
        }
        const trashed = (await flashbackPhotoRepo().find({ select: { photoId: true }, where: { flashbackId: fb.id } })).map((r) => r.photoId).filter((id) => !live.has(id));
        const all = [...photoIds, ...trashed];
        if (all.length) {
            const cases = all.map(() => "WHEN ? THEN ?").join(" ");
            const params = [...all.flatMap((id, i) => [id, i]), fb.id, ...all];
            await flashbackPhotoRepo().query(`UPDATE \`flashback_photos\` SET \`position\` = CASE \`photoId\` ${cases} END WHERE \`flashbackId\` = ? AND \`photoId\` IN (${all.map(() => "?").join(",")})`, params);
        }
        await this.touch(fb.id);
    }

    async setSettings(userId: string, req: FlashbackSettingsRequest): Promise<void> {
        const fb = await this.getOpen(userId);
        const change: Partial<FlashbackEntity> = {};
        if (req.slotSec !== undefined) change.slotSec = req.slotSec;
        if (req.reshuffle) change.seed = newSeed();
        if (req.outputHeight !== undefined) change.outputHeight = req.outputHeight;
        if (Object.keys(change).length) await flashbackRepo().update({ id: fb.id }, change);
    }

    async addSong(userId: string, song: FlashbackSong): Promise<void> {
        const fb = await this.getOpen(userId);
        if (!(song.durationSec > 0)) {
            throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "A song needs a length to be used" });
        }
        if (fb.songs.some((s) => songKey(s) === songKey(song))) {
            throw new AppErrorV2({ code: ErrorCodes.ALREADY_EXISTS, message: "The song is already in the Flashback" });
        }
        const { missing: _missing, ...stored } = song;
        await flashbackRepo().update({ id: fb.id }, { songs: [...fb.songs, stored] });
    }

    async removeSong(userId: string, key: FlashbackSongQuery): Promise<void> {
        const fb = await this.getOpen(userId);
        await flashbackRepo().update({ id: fb.id }, { songs: fb.songs.filter((s) => songKey(s) !== songKey(key)) });
    }

    /** Sets the order of the songs. The list must be exactly the songs in the project. */
    async setSongOrder(userId: string, keys: FlashbackSongQuery[]): Promise<void> {
        const fb = await this.getOpen(userId);
        const byKey = new Map(fb.songs.map((s) => [songKey(s), s]));
        if (byKey.size !== keys.length || keys.some((k) => !byKey.has(songKey(k))) || new Set(keys.map(songKey)).size !== keys.length) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The song list changed, reload and try again" });
        }
        await flashbackRepo().update({ id: fb.id }, { songs: keys.map((k) => byKey.get(songKey(k))!) });
    }

    /** The workbench becomes a saved Flashback; the next workbench is a new, empty one. */
    async save(userId: string, name: string): Promise<FlashbackDetail> {
        const fb = await this.getOpen(userId);
        if (!(await flashbackPhotoRepo().existsBy({ flashbackId: fb.id }))) {
            throw new AppErrorV2({ code: ErrorCodes.INVALID_STATE, message: "There is nothing to save, add photos first" });
        }
        await flashbackRepo().update({ id: fb.id }, { status: "saved", name: name.trim() });
        return this.getFlashback(userId, fb.id);
    }

    /** Saved Flashbacks of the user, newest change first. */
    async list(userId: string): Promise<FlashbackSummary[]> {
        const saved = await flashbackRepo().find({ where: { createdBy: userId, status: "saved" }, order: { updatedAt: "DESC", id: "DESC" } });
        if (!saved.length) return [];
        const rows: { flashbackId: number; count: string }[] = await photoRepo()
            .createQueryBuilder("p")
            .innerJoin(FlashbackPhotoEntity, "fp", "fp.photoId = p.id")
            .select("fp.flashbackId", "flashbackId")
            .addSelect("COUNT(*)", "count")
            .where("fp.flashbackId IN (:...ids)", { ids: saved.map((f) => f.id) })
            .groupBy("fp.flashbackId")
            .getRawMany();
        const counts = new Map(rows.map((r) => [Number(r.flashbackId), Number(r.count)]));
        return saved.map((fb) => {
            const photoCount = counts.get(fb.id) ?? 0;
            const { lengthSec } = computeTiming({ photoCount, songSecs: fb.songs.map((s) => s.durationSec), slotSec: fb.slotSec });
            return { id: fb.id, name: fb.name, photoCount, lengthSec, vidClipId: fb.vidClipId, updatedAt: fb.updatedAt.toISO()! };
        });
    }

    /**
     * Makes a saved Flashback the workbench. An empty workbench is dropped; one with photos or songs is not touched:
     * the user saves or deletes it first (CONFLICT), so nothing is lost by opening.
     */
    async open(userId: string, id: number): Promise<FlashbackDetail> {
        const target = await this.findOwn(userId, id);
        if (target.status === "open") return this.detail(target);
        const current = await flashbackRepo().findOne({ where: { createdBy: userId, status: "open" } });
        if (current) {
            const hasContent = current.songs.length > 0 || (await flashbackPhotoRepo().existsBy({ flashbackId: current.id }));
            if (hasContent) {
                throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The workbench has photos or songs, save or delete it first" });
            }
            await flashbackRepo().delete({ id: current.id });
            await removeOutputs(current.id);
        }
        await flashbackRepo().update({ id: target.id }, { status: "open" });
        return this.getFlashback(userId, target.id);
    }

    /** Deletes a project (the workbench too: the next one starts empty). The VID clip of a render is not touched. */
    async delete(userId: string, id: number): Promise<void> {
        const fb = await this.findOwn(userId, id);
        await flashbackRepo().delete({ id: fb.id });
        await removeOutputs(fb.id);
    }
}

export const flashbackService = new FlashbackService();
