import { PhotoInfo, TimelinePhoto, TrashContent, TrashImpact } from "@pic/common";
import { In, IsNull, Not } from "typeorm";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import path from "path";
import { FavoriteEntity } from "../db/entities/FavoriteEntity";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { albumPhotoRepo, favoriteRepo, photoRepo, photoTagRepo } from "../db/repositories";
import { albumService } from "./album.service";
import { updatePhotos } from "./photo-search";
import { shownSize, toTimelinePhoto } from "./photo-view";
import { tagService } from "./tag.service";
import { picConfig } from "../pic.config";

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
