import { AlbumDetail, AlbumSummary, PhotoTag, TimelinePhoto } from "@pic/common";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { In } from "typeorm";
import { AlbumEntity } from "../db/entities/AlbumEntity";
import { AlbumPhotoEntity } from "../db/entities/AlbumPhotoEntity";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { albumPhotoRepo, albumRepo, photoRepo } from "../db/repositories";
import { updatePhotos } from "./photo-search";
import { imageVersion, toTimelinePhoto } from "./photo-view";

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such album", params: { resource: "album" } });

const cleanName = (name: string): string => {
    const text = name.trim();
    if (!text) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "An album needs a name" });
    return text;
};


class AlbumService {
    private async findAlbum(id: number): Promise<AlbumEntity> {
        const album = await albumRepo().findOneBy({ id });
        if (!album) throw notFound();
        return album;
    }

    private async photoIds(albumId: number): Promise<number[]> {
        return (await albumPhotoRepo().find({ select: { photoId: true }, where: { albumId } })).map((row) => row.photoId);
    }

    /** The first photo of an album by date, used as the cover while none is chosen. */
    private async firstPhoto(albumId: number): Promise<PhotoEntity | null> {
        return photoRepo()
            .createQueryBuilder("p")
            .innerJoin(AlbumPhotoEntity, "ap", "ap.photoId = p.id AND ap.albumId = :albumId", { albumId })
            .orderBy("p.takenAt", "ASC")
            .addOrderBy("p.id", "ASC")
            .limit(1)
            .getOne();
    }

    private async summarize(album: AlbumEntity): Promise<AlbumSummary> {
        const count = await photoRepo()
            .createQueryBuilder("p")
            .innerJoin(AlbumPhotoEntity, "ap", "ap.photoId = p.id AND ap.albumId = :albumId", { albumId: album.id })
            .getCount(); // not albumPhotoRepo().countBy: links of trashed photos stay
        const cover = (album.coverPhotoId ? await photoRepo().findOneBy({ id: album.coverPhotoId }) : null) ?? (await this.firstPhoto(album.id));
        return { id: album.id, name: album.name, count, cover: cover ? { id: cover.id, sha256: imageVersion(cover) } : null };
    }

    /** Every album by name. */
    async getAlbums(): Promise<AlbumSummary[]> {
        const albums = await albumRepo().find({ order: { name: "ASC" } });
        return Promise.all(albums.map((a) => this.summarize(a)));
    }

    /** Id and name of every album by name, without the counts and covers (for the pick-an-album menus). */
    async getAlbumNames(): Promise<PhotoTag[]> {
        return albumRepo().find({ select: { id: true, name: true }, order: { name: "ASC" } });
    }

    async getPhotoAlbums(photoId: number): Promise<PhotoTag[]> {
        return albumPhotoRepo()
            .createQueryBuilder("ap")
            .innerJoin("ap.album", "a")
            .select(["a.id AS id", "a.name AS name"])
            .where("ap.photoId = :photoId", { photoId })
            .orderBy("a.name", "ASC")
            .getRawMany<PhotoTag>();
    }

    async getAlbum(id: number): Promise<AlbumDetail> {
        const album = await this.findAlbum(id);
        const photos = await photoRepo()
            .createQueryBuilder("p")
            .innerJoin(AlbumPhotoEntity, "ap", "ap.photoId = p.id AND ap.albumId = :id", { id })
            .orderBy("p.takenAt", "ASC")
            .addOrderBy("p.id", "ASC")
            .getMany();
        return { album: { id: album.id, name: album.name, coverPhotoId: album.coverPhotoId }, photos: photos.map(toTimelinePhoto) };
    }

    async createAlbum(name: string): Promise<AlbumSummary> {
        const album = await albumRepo().save(new AlbumEntity({ name: cleanName(name), coverPhotoId: null }));
        return this.summarize(album);
    }

    async renameAlbum(id: number, name: string): Promise<void> {
        const album = await this.findAlbum(id);
        await albumRepo().update({ id: album.id }, { name: cleanName(name) });
        updatePhotos(await this.photoIds(album.id));
    }

    /** Deletes the album only; its photos stay in the library. */
    async deleteAlbum(id: number): Promise<void> {
        const album = await this.findAlbum(id);
        const photoIds = await this.photoIds(album.id);
        await albumRepo().delete({ id: album.id });
        updatePhotos(photoIds);
    }

    /** Puts photos in an album; the ones already in it are left as they are. Unknown photo ids are an error. */
    async addPhotos(id: number, photoIds: number[]): Promise<void> {
        const album = await this.findAlbum(id);
        const found = await photoRepo().find({ select: { id: true }, where: { id: In(photoIds) } });
        if (found.length !== photoIds.length) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such photo", params: { resource: "photo" } });
        }
        await albumPhotoRepo().upsert(
            photoIds.map((photoId) => ({ albumId: album.id, photoId })),
            ["albumId", "photoId"],
        );
        updatePhotos(photoIds);
    }

    /** Takes a photo out of an album (the photo stays in the library). A cover that leaves goes back to the default. */
    async removePhoto(id: number, photoId: number): Promise<void> {
        const album = await this.findAlbum(id);
        await albumPhotoRepo().delete({ albumId: album.id, photoId });
        updatePhotos([photoId]);
        if (album.coverPhotoId === photoId) await albumRepo().update({ id: album.id }, { coverPhotoId: null });
    }

    async setCover(id: number, photoId: number): Promise<void> {
        const album = await this.findAlbum(id);
        if (!(await albumPhotoRepo().existsBy({ albumId: album.id, photoId }))) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "The photo is not in the album", params: { resource: "photo" } });
        }
        await albumRepo().update({ id: album.id }, { coverPhotoId: photoId });
    }
}

export const albumService = new AlbumService();
