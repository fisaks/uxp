import {
    AddFlashbackPhotosRequest,
    AddFlashbackPhotosResult,
    FlashbackDetail,
    FlashbackFramingRequest,
    FlashbackPhotoFraming,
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
import { DateTime } from "luxon";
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

const notFound = () =>
    new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such Flashback", params: { resource: "flashback" } });

const newSeed = (): number => randomInt(0, 2 ** 32);

const songKey = (s: FlashbackSongQuery) => `${s.source}\u0000${s.id}`;

class FlashbackService {
    private async findActive(userId: string): Promise<FlashbackEntity | null> {
        return flashbackRepo().findOne({ where: { createdBy: userId, active: true }, order: { id: "ASC" } });
    }

    private async createEmpty(userId: string, name?: string): Promise<FlashbackEntity> {
        const day = DateTime.now().toISODate();
        return flashbackRepo().save(
            new FlashbackEntity({
                createdBy: userId,
                active: true,
                name: name?.trim() || `Flashback ${day}`,
                slotSec: null,
                seed: newSeed(),
                songs: [],
                outputHeight: 1080,
            })
        );
    }

    /** The user's active project; an empty one is made on the first call (and after the active one was deleted). */
    private async getOpen(userId: string): Promise<FlashbackEntity> {
        return (await this.findActive(userId)) ?? this.createEmpty(userId);
    }

    /** A project with nothing in it and no video: not worth keeping when the user moves on to another. */
    private async isUnused(fb: FlashbackEntity): Promise<boolean> {
        return fb.songs.length === 0 && !fb.vidClipId && !(await flashbackPhotoRepo().existsBy({ flashbackId: fb.id }));
    }

    /** Takes the active mark off the current project (an unused one is deleted instead), before another becomes active. */
    private async retireActive(userId: string, exceptId?: number): Promise<void> {
        const current = await this.findActive(userId);
        if (!current || current.id === exceptId) return;
        if (await this.isUnused(current)) {
            await flashbackRepo().delete({ id: current.id });
            await removeOutputs(current.id);
        } else {
            await flashbackRepo().update({ id: current.id }, { active: false });
        }
    }

    async findOwn(userId: string, id: number): Promise<FlashbackEntity> {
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

    /** The photos that are not framed the usual way, by photo id. */
    async framingOf(flashbackId: number): Promise<Map<number, FlashbackPhotoFraming>> {
        const rows = await flashbackPhotoRepo().find({ where: { flashbackId } });
        return new Map(
            rows
                .filter((r) => r.fit || r.focusX !== null || r.focusY !== null)
                .map((r) => [r.photoId, { photoId: r.photoId, fit: r.fit, focusX: r.focusX, focusY: r.focusY }])
        );
    }

    private async detail(fb: FlashbackEntity): Promise<FlashbackDetail> {
        const photos = await this.livePhotos(fb.id);
        const framing = await this.framingOf(fb.id);
        const total = await flashbackPhotoRepo().countBy({ flashbackId: fb.id });
        const timing = computeTiming({ photoCount: photos.length, songSecs: fb.songs.map((s) => s.durationSec), slotSec: fb.slotSec });
        const video = await this.videoInfo(fb, photos, framing);
        return {
            id: fb.id,
            name: fb.name,
            active: fb.active,
            slotSec: fb.slotSec,
            seed: fb.seed,
            outputHeight: fb.outputHeight,
            vidClipId: video?.clipId ?? null,
            video,
            photos: photos.map(toTimelinePhoto),
            framing: photos.flatMap((p) => framing.get(p.id) ?? []),
            trashedCount: total - photos.length,
            songs: fb.songs,
            timing,
            preview: await this.previewInfo(fb, photos, framing),
        };
    }

    /** What a render of the project would be made from now. */
    hashOf(fb: FlashbackEntity, photos: PhotoEntity[], mode: FlashbackRenderMode, framing: Map<number, FlashbackPhotoFraming>): string {
        return settingsHash({
            mode,
            photos: photos.map((p) => ({ id: p.id, version: toTimelinePhoto(p).sha256, framing: framing.get(p.id) })),
            songs: fb.songs,
            slotSec: fb.slotSec,
            seed: fb.seed,
            outputHeight: fb.outputHeight,
        });
    }

    /**
     * The clip of the last render. VID is asked whether it still exists: gone (NOT_FOUND) clears the link, so the page shows "removed in VID";
     * VID not reachable keeps the link as stored (`checked: false`), this call never fails because of it.
     */
    private async videoInfo(fb: FlashbackEntity, photos: PhotoEntity[], framing: Map<number, FlashbackPhotoFraming>): Promise<FlashbackVideoInfo | null> {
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
        return { clipId: fb.vidClipId, outOfDate: fb.renderedSettingsHash !== this.hashOf(fb, photos, "full", framing), checked };
    }

    private async previewInfo(fb: FlashbackEntity, photos: PhotoEntity[], framing: Map<number, FlashbackPhotoFraming>): Promise<FlashbackPreviewInfo> {
        const available = fb.previewSettingsHash !== null && (await fileExists(outputPath(fb.id, "draft")));
        const outOfDate = available && fb.previewSettingsHash !== this.hashOf(fb, photos, "draft", framing);
        return { available, outOfDate, restorable: outOfDate && fb.previewSnapshot !== null };
    }

    /** The project (the user's workbench when `id` is null) and its photos as they are now, for a render. */
    async snapshot(
        userId: string,
        id: number | null
    ): Promise<{ fb: FlashbackEntity; photos: PhotoEntity[]; framing: Map<number, FlashbackPhotoFraming> }> {
        const fb = id === null ? await this.getOpen(userId) : await this.findOwn(userId, id);
        return { fb, photos: await this.livePhotos(fb.id), framing: await this.framingOf(fb.id) };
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
        return {
            flashbackName: fb.name ?? "Flashback",
            added: fresh.length,
            skipped,
            alreadyThere: photos.length - fresh.length,
            addedPhotoIds: fresh,
        };
    }

    /** Sets how a photo is framed in the workbench. No framing at all (not fit, no focus) puts it back to the usual cut around the centre. */
    async setFraming(userId: string, photoId: number, req: FlashbackFramingRequest): Promise<void> {
        const fb = await this.getOpen(userId);
        const result = await flashbackPhotoRepo().update(
            { flashbackId: fb.id, photoId },
            { fit: req.fit, focusX: req.fit ? null : req.focusX, focusY: req.fit ? null : req.focusY }
        );
        if (!result.affected) throw notFound();
        await this.touch(fb.id);
    }

    async removePhoto(userId: string, photoId: number): Promise<void> {
        const fb = await this.getOpen(userId);
        await flashbackPhotoRepo().delete({ flashbackId: fb.id, photoId });
        await this.touch(fb.id);
    }

    /** Takes several photos out at once (a selection). */
    async removePhotos(userId: string, photoIds: number[]): Promise<void> {
        const fb = await this.getOpen(userId);
        if (!photoIds.length) return;
        await flashbackPhotoRepo().delete({ flashbackId: fb.id, photoId: In(photoIds) });
        await this.touch(fb.id);
    }

    /** Sets the order of the photos. The list must be exactly the photos in the project (the ones in the trash keep to the end). */
    async setPhotoOrder(userId: string, photoIds: number[]): Promise<void> {
        const fb = await this.getOpen(userId);
        const live = new Set((await this.livePhotos(fb.id)).map((p) => p.id));
        if (live.size !== photoIds.length || photoIds.some((id) => !live.has(id))) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The photo list changed, reload and try again" });
        }
        const trashed = (await flashbackPhotoRepo().find({ select: { photoId: true }, where: { flashbackId: fb.id } }))
            .map((r) => r.photoId)
            .filter((id) => !live.has(id));
        const all = [...photoIds, ...trashed];
        if (all.length) {
            const cases = all.map(() => "WHEN ? THEN ?").join(" ");
            const params = [...all.flatMap((id, i) => [id, i]), fb.id, ...all];
            await flashbackPhotoRepo().query(
                `UPDATE \`flashback_photos\` SET \`position\` = CASE \`photoId\` ${cases} END WHERE \`flashbackId\` = ? AND \`photoId\` IN (${all.map(() => "?").join(",")})`,
                params
            );
        }
        await this.touch(fb.id);
    }

    async setSettings(userId: string, req: FlashbackSettingsRequest): Promise<void> {
        const fb = await this.getOpen(userId);
        const change: Partial<FlashbackEntity> = {};
        if (req.slotSec !== undefined) change.slotSec = req.slotSec;
        if (req.reshuffle) change.seed = newSeed();
        else if (req.seed !== undefined) change.seed = req.seed;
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

    /**
     * Puts the active project back to what its last preview was made from: photos in that order, songs, seconds per photo and effects (not the resolution).
     * Photos that are gone or in the trash since are left out.
     */
    async restorePreview(userId: string): Promise<FlashbackDetail> {
        const fb = await this.getOpen(userId);
        const snapshot = fb.previewSnapshot;
        if (!snapshot) throw new AppErrorV2({ code: ErrorCodes.INVALID_STATE, message: "There is no preview to go back to" });
        const alive = new Set((await photoRepo().find({ select: { id: true }, where: { id: In(snapshot.photoIds) } })).map((p) => p.id));
        const photoIds = snapshot.photoIds.filter((id) => alive.has(id));
        const framing = new Map((snapshot.framing ?? []).map((f) => [f.photoId, f]));
        await flashbackPhotoRepo().delete({ flashbackId: fb.id });
        if (photoIds.length)
            await flashbackPhotoRepo().insert(
                photoIds.map((photoId, position) => ({
                    flashbackId: fb.id,
                    photoId,
                    position,
                    fit: framing.get(photoId)?.fit ?? false,
                    focusX: framing.get(photoId)?.focusX ?? null,
                    focusY: framing.get(photoId)?.focusY ?? null,
                }))
            );
        await flashbackRepo().update(
            { id: fb.id },
            { songs: snapshot.songs, slotSec: snapshot.slotSec, seed: snapshot.seed }
        );
        await this.touch(fb.id);
        return this.getFlashback(userId, fb.id);
    }

    /** Gives a project a name. */
    async rename(userId: string, id: number, name: string): Promise<FlashbackDetail> {
        const fb = await this.findOwn(userId, id);
        await flashbackRepo().update({ id: fb.id }, { name: name.trim() });
        return this.getFlashback(userId, fb.id);
    }

    /** Takes every photo and song out of the active project; its name, settings and video link stay. */
    async clear(userId: string): Promise<FlashbackDetail> {
        const fb = await this.getOpen(userId);
        await flashbackPhotoRepo().delete({ flashbackId: fb.id });
        await flashbackRepo().update({ id: fb.id }, { songs: [] });
        return this.getFlashback(userId, fb.id);
    }

    /** The projects of the user by name, so the order stays put while they are edited (as for albums). */
    async list(userId: string): Promise<FlashbackSummary[]> {
        const all = await flashbackRepo().find({ where: { createdBy: userId }, order: { name: "ASC", id: "ASC" } });
        if (!all.length) return [];
        const rows: { flashbackId: number; count: string; first: number }[] = await photoRepo()
            .createQueryBuilder("p")
            .innerJoin(FlashbackPhotoEntity, "fp", "fp.photoId = p.id")
            .select("fp.flashbackId", "flashbackId")
            .addSelect("COUNT(*)", "count")
            .addSelect("MIN(fp.position)", "first")
            .where("fp.flashbackId IN (:...ids)", { ids: all.map((f) => f.id) })
            .groupBy("fp.flashbackId")
            .getRawMany();
        const counts = new Map(rows.map((r) => [Number(r.flashbackId), Number(r.count)]));
        // The cover is the photo at the first position of each project (a few projects, so one small lookup each).
        const coverIds = new Map<number, number>();
        for (const r of rows) {
            const link = await flashbackPhotoRepo().findOneBy({ flashbackId: Number(r.flashbackId), position: Number(r.first) });
            if (link) coverIds.set(Number(r.flashbackId), link.photoId);
        }
        const coverPhotos = coverIds.size ? await photoRepo().find({ where: { id: In([...coverIds.values()]) } }) : [];
        const covers = new Map(coverPhotos.map((p) => [p.id, p]));
        // Only projects with a video need their photos for the fingerprint.
        const outOfDate = new Map<number, boolean>();
        for (const fb of all.filter((f) => f.vidClipId)) {
            outOfDate.set(fb.id, fb.renderedSettingsHash !== this.hashOf(fb, await this.livePhotos(fb.id), "full", await this.framingOf(fb.id)));
        }
        return all.map((fb) => {
            const photoCount = counts.get(fb.id) ?? 0;
            const cover = covers.get(coverIds.get(fb.id) ?? 0);
            const { lengthSec } = computeTiming({ photoCount, songSecs: fb.songs.map((s) => s.durationSec), slotSec: fb.slotSec });
            return {
                id: fb.id,
                name: fb.name,
                photoCount,
                lengthSec,
                vidClipId: fb.vidClipId,
                videoOutOfDate: outOfDate.get(fb.id) ?? null,
                updatedAt: fb.updatedAt.toISO()!,
                active: fb.active,
                cover: cover ? toTimelinePhoto(cover) : null,
            };
        });
    }

    /** Starts a new project and makes it active. When the active one is still empty it is the new one (nothing to start). */
    async create(userId: string, name?: string): Promise<FlashbackDetail> {
        const current = await this.findActive(userId);
        if (current && (await this.isUnused(current))) {
            if (name?.trim()) await flashbackRepo().update({ id: current.id }, { name: name.trim() });
            return this.getFlashback(userId, current.id);
        }
        if (current) await flashbackRepo().update({ id: current.id }, { active: false });
        return this.detail(await this.createEmpty(userId, name));
    }

    /**
     * Copies a project (photos in order, songs, seconds per photo, effects seed, resolution) into a new one and makes that active.
     * The video link and the preview are not copied: the copy has not been rendered.
     */
    async duplicate(userId: string, id: number): Promise<FlashbackDetail> {
        const source = await this.findOwn(userId, id);
        await this.retireActive(userId);
        const copy = await flashbackRepo().save(
            new FlashbackEntity({
                createdBy: userId,
                active: true,
                name: `${source.name ?? "Flashback"} (copy)`.slice(0, 200),
                slotSec: source.slotSec,
                seed: source.seed,
                songs: source.songs.map(({ source: from, id: songId, title, artist, durationSec, gainDb }) => ({
                    source: from,
                    id: songId,
                    title,
                    artist,
                    durationSec,
                    gainDb,
                })),
                outputHeight: source.outputHeight,
            })
        );
        const rows = await flashbackPhotoRepo().find({ where: { flashbackId: source.id }, order: { position: "ASC" } });
        if (rows.length)
            await flashbackPhotoRepo().insert(rows.map((r) => ({ flashbackId: copy.id, photoId: r.photoId, position: r.position, fit: r.fit, focusX: r.focusX, focusY: r.focusY })));
        return this.getFlashback(userId, copy.id);
    }

    /** Makes a project the active one. The one that was active stays as it is (deleted only when it was empty). */
    async open(userId: string, id: number): Promise<FlashbackDetail> {
        const target = await this.findOwn(userId, id);
        if (target.active) return this.detail(target);
        await this.retireActive(userId, target.id);
        await flashbackRepo().update({ id: target.id }, { active: true });
        return this.getFlashback(userId, target.id);
    }

    /** Deletes a project (the active one too: an empty one is made when the page needs it). The VID clip of a render is not touched. */
    async delete(userId: string, id: number): Promise<void> {
        const fb = await this.findOwn(userId, id);
        await flashbackRepo().delete({ id: fb.id });
        await removeOutputs(fb.id);
    }
}

export const flashbackService = new FlashbackService();
