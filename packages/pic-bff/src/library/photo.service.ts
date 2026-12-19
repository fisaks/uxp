import { AdjustResult, AdjustSettings, PhotoInfo, PhotoRefusal, RedEyeRequest, RedEyeSpot, TimelinePhoto, TrashContent, TrashImpact } from "@pic/common";
import { In, IsNull, Not } from "typeorm";
import { AppErrorV2, AppLogger, runBackgroundTask } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import path from "path";
import sharp from "sharp";
import { FavoriteEntity } from "../db/entities/FavoriteEntity";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { albumPhotoRepo, favoriteRepo, photoRepo, photoTagRepo } from "../db/repositories";
import { albumService } from "./album.service";
import { updatePhotos } from "./photo-search";
import { imageVersion, shownSize, toTimelinePhoto } from "./photo-view";
import { tagService } from "./tag.service";
import { AppDataSource } from "../db/typeorm.config";
import { picConfig } from "../pic.config";
import { PREVIEW_LONG_SIDE, pruneDerived, render, sweepDerived } from "./derived-images";
import { normalizeAdjust, suggestAdjust } from "./adjust";
import { findRedEye } from "./red-eye";

class PhotoService {
    /** The photo and where its file lies; throws NOT_FOUND when there is no such photo or no library folder. A photo in the Trash is found only with `inTrash`. */
    async findPhoto(id: number, inTrash = false): Promise<{ photo: PhotoEntity; file: string }> {
        const photo = await photoRepo().findOne({ where: { id }, withDeleted: inTrash });
        if (!photo || !picConfig.mediaRoot) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such photo", params: { resource: "photo" } });
        }
        return { photo, file: path.join(picConfig.mediaRoot, photo.relPath) };
    }

    /** Also for a photo in the Trash: the viewer shows its details there too. */
    async getInfo(id: number, userId: string): Promise<PhotoInfo> {
        const { photo } = await this.findPhoto(id, true);
        const favorite = await favoriteRepo().existsBy({ userId, photoId: photo.id });
        return {
            id: photo.id,
            relPath: photo.relPath,
            takenAt: photo.takenAt.toISO()!,
            takenAtSource: photo.takenAtSource,
            day: photo.takenAt.toFormat("yyyy-MM-dd"),
            cameraModel: photo.cameraModel,
            ...shownSize(photo),
            rotation: photo.rotation,
            redEyeCount: photo.redEye?.length ?? 0,
            adjust: photo.adjust,
            size: photo.size,
            mimeType: photo.mimeType,
            caption: photo.caption,
            favorite,
            tags: await tagService.getPhotoTags(photo.id),
            albums: await albumService.getPhotoAlbums(photo.id),
        };
    }

    /** Hearts or un-hearts a photo for one user. */
    async setFavorite(id: number, userId: string, favorite: boolean): Promise<void> {
        const { photo } = await this.findPhoto(id);
        const key = { userId, photoId: photo.id };
        if (favorite) await favoriteRepo().upsert(key, ["userId", "photoId"]);
        else await favoriteRepo().delete(key);
    }

    /** Hearts or un-hearts many photos for one user; ids that are not photos are ignored. */
    async setFavorites(photoIds: number[], userId: string, favorite: boolean): Promise<void> {
        if (!favorite) {
            await favoriteRepo().delete({ userId, photoId: In(photoIds) });
            return;
        }
        const existing = await photoRepo().find({ select: { id: true }, where: { id: In(photoIds) } });
        if (existing.length) await favoriteRepo().upsert(existing.map((p) => ({ userId, photoId: p.id })), ["userId", "photoId"]);
    }

    /** Sets the caption (trimmed); an empty text clears it. A scan does not touch it. */
    async setCaption(id: number, caption: string): Promise<void> {
        const { photo } = await this.findPhoto(id);
        await photoRepo().update({ id: photo.id }, { caption: caption.trim() || null });
        updatePhotos([photo.id]);
    }

    /** These photos in the order of the ids; an id with no photo is left out. */
    async getPhotosInOrder(ids: number[]): Promise<TimelinePhoto[]> {
        const byId = new Map((await photoRepo().findBy({ id: In(ids) })).map((p) => [p.id, p]));
        return ids.flatMap((id) => {
            const p = byId.get(id);
            return p ? [toTimelinePhoto(p)] : [];
        });
    }

    /** Turns photos a quarter (90 = clockwise, -90 = anticlockwise) or half on top of what they have. Only the setting changes; the file stays as it is and the images are made again when asked for. */
    async rotate(photoIds: number[], angle: number): Promise<void> {
        await photoRepo()
            .createQueryBuilder()
            .update()
            .set({ rotation: () => "MOD(CAST(rotation AS SIGNED) + :angle + 360, 360)" })
            .where("id IN (:...photoIds)", { photoIds, angle })
            .execute();
        const photos = await photoRepo().find({ select: { sha256: true }, where: { id: In(photoIds) } });
        await this.pruneLeftLooks([...new Set(photos.map((p) => p.sha256))]);
    }

    /** Removes the cached images of the looks the photos with these contents have left (the new look is made when asked for). A failure only leaves files for the sweep. */
    private async pruneLeftLooks(shas: string[]): Promise<void> {
        for (const sha256 of shas) {
            try {
                const same = await photoRepo().find({ select: { sha256: true, rotation: true, redEye: true, adjust: true }, where: { sha256 }, withDeleted: true });
                await pruneDerived(sha256, same);
            } catch (error) {
                AppLogger.warn(undefined, { message: "[Cache] Could not remove images of an old look", error });
            }
        }
    }

    /** Deletes cached images no photo uses (also from before this clean-up existed or after a crash). */
    async sweepCache(): Promise<void> {
        await runBackgroundTask(AppDataSource, async () => {
            const photos = await photoRepo().find({ select: { sha256: true, rotation: true, redEye: true, adjust: true }, withDeleted: true });
            const { files, bytes } = await sweepDerived(photos);
            if (files) AppLogger.info(undefined, { message: `[Cache] Swept ${files} unused images (${(bytes / 1048576).toFixed(1)} MB)` });
        });
    }

    /** A tap in the photo as shown, as a place in the photo as the EXIF orientation shows it (what a red-eye fix is stored in), so a later turn does not move the fix. */
    private toOriented(rotation: number, x: number, y: number): { x: number; y: number } {
        if (rotation === 90) return { x: y, y: 1 - x };
        if (rotation === 180) return { x: 1 - x, y: 1 - y };
        if (rotation === 270) return { x: 1 - y, y: x };
        return { x, y };
    }

    /** Fixes the red eye at a tap: finds the red area (or takes the radius given), and keeps it as one more fix. The file is not changed. Throws UNPROCESSABLE (reason NO_RED_EYE) when there is nothing red at the tap. */
    async addRedEye(id: number, tap: RedEyeRequest): Promise<void> {
        const { photo, file } = await this.findPhoto(id);
        const at = this.toOriented(photo.rotation, tap.x, tap.y);
        let spot: RedEyeSpot | null;
        let size = { width: 1, height: 1 };
        if (tap.r) {
            spot = { ...at, r: tap.r, ...(tap.strength ? { s: tap.strength } : {}), m: true };
        } else {
            const { data, info } = await sharp(file, { failOn: "none" }).autoOrient().removeAlpha().raw().toBuffer({ resolveWithObject: true });
            size = { width: info.width, height: info.height };
            spot = findRedEye({ data, width: info.width, height: info.height, channels: info.channels }, at.x, at.y, tap.strength);
            // A second tap on the same eye (a double tap) finds the same red area: it is already fixed, so not one more fix to take back.
            const long = Math.max(size.width, size.height);
            const same = spot && photo.redEye?.some((old) => !old.m && !spot!.m && (old.s ?? 0) === (spot!.s ?? 0) && Math.hypot((old.x - spot!.x) * size.width, (old.y - spot!.y) * size.height) < Math.max(old.r, spot!.r) * long * 0.5);
            if (same) return;
        }
        if (!spot) throw new AppErrorV2({ code: ErrorCodes.UNPROCESSABLE, message: "There is no red eye at that spot", params: { reason: "NO_RED_EYE" satisfies PhotoRefusal } });
        await photoRepo().update({ id: photo.id }, { redEye: [...(photo.redEye ?? []), spot] });
        await this.pruneLeftLooks([photo.sha256]);
    }

    /** Takes back the last red-eye fix (`all` false) or all of them. */
    async removeRedEye(id: number, all: boolean): Promise<void> {
        const { photo } = await this.findPhoto(id);
        const left = all ? [] : (photo.redEye ?? []).slice(0, -1);
        await photoRepo().update({ id: photo.id }, { redEye: left.length ? left : null });
        await this.pruneLeftLooks([photo.sha256]);
    }

    /** Sets the adjustment (an empty one takes it away). Only the setting changes; the images are made when asked for. */
    async setAdjust(id: number, settings: AdjustSettings): Promise<AdjustResult> {
        const { photo } = await this.findPhoto(id);
        const adjust = normalizeAdjust(settings);
        await photoRepo().update({ id: photo.id }, { adjust });
        await this.pruneLeftLooks([photo.sha256]);
        return { version: imageVersion({ ...photo, adjust }) };
    }

    /** What Auto suggests for the photo (not saved). */
    async suggestAdjust(id: number): Promise<AdjustSettings> {
        const { file } = await this.findPhoto(id);
        const { data, info } = await sharp(file, { failOn: "none" }).autoOrient().resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        return suggestAdjust({ data, width: info.width, height: info.height, channels: info.channels }) ?? {};
    }

    /** A small image with settings that are not saved, for while a slider is dragged. Not cached. */
    async previewAdjust(id: number, settings: AdjustSettings, big = false): Promise<Buffer> {
        const { photo, file } = await this.findPhoto(id);
        const image = await render(file, { rotation: photo.rotation, redEye: photo.redEye, adjust: normalizeAdjust(settings) }, big ? PREVIEW_LONG_SIDE : 1200);
        return image.webp({ quality: big ? 80 : 75 }).toBuffer();
    }

    /** Moves photos to the Trash: they leave the timeline, search, tags, albums and favorites, but nothing is deleted. Photos already there keep their date. */
    async trash(photoIds: number[]): Promise<void> {
        await photoRepo().createQueryBuilder().softDelete().where("id IN (:...photoIds) AND deletedAt IS NULL", { photoIds }).execute();
        updatePhotos(photoIds);
    }

    /** How many of these photos are in an album, have a tag or are a favorite of any user (what the Trash would take them out of). */
    async trashImpact(photoIds: number[]): Promise<TrashImpact> {
        const count = async (repo: typeof albumPhotoRepo | typeof photoTagRepo | typeof favoriteRepo): Promise<number> => {
            const row = await repo()
                .createQueryBuilder("r")
                .select("COUNT(DISTINCT r.photoId)", "n")
                .where("r.photoId IN (:...photoIds)", { photoIds })
                .getRawOne<{ n: string }>();
            return Number(row?.n ?? 0);
        };
        return { inAlbum: await count(albumPhotoRepo), tagged: await count(photoTagRepo), favorite: await count(favoriteRepo) };
    }

    /** Takes photos out of the Trash; their tags, albums and favorites are as they were. */
    async restore(photoIds: number[]): Promise<void> {
        await photoRepo().createQueryBuilder().restore().where("id IN (:...photoIds) AND deletedAt IS NOT NULL", { photoIds }).execute();
        updatePhotos(photoIds);
    }

    /** The Trash, the last deleted first. */
    async getTrash(): Promise<TrashContent> {
        const photos = await photoRepo().find({ withDeleted: true, where: { deletedAt: Not(IsNull()) }, order: { deletedAt: "DESC", id: "DESC" } });
        return {
            retentionDays: picConfig.trashRetentionDays,
            photos: photos.map((p) => ({ ...toTimelinePhoto(p), deletedAt: p.deletedAt!.toISO()!, size: p.size })),
        };
    }

    /** The photos one user has hearted, oldest first. */
    async getFavorites(userId: string): Promise<TimelinePhoto[]> {
        const photos = await photoRepo()
            .createQueryBuilder("p")
            .innerJoin(FavoriteEntity, "f", "f.photoId = p.id AND f.userId = :userId", { userId })
            .orderBy("p.takenAt", "ASC")
            .addOrderBy("p.id", "ASC")
            .getMany();
        return photos.map(toTimelinePhoto);
    }
}

export const photoService = new PhotoService();
