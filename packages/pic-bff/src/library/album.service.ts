import { AlbumDetail, AlbumSummary, PhotoTag, TimelinePhoto } from "@pic/common";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { In } from "typeorm";
import { AlbumEntity } from "../db/entities/AlbumEntity";
import { AlbumPhotoEntity } from "../db/entities/AlbumPhotoEntity";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { albumPhotoRepo, albumRepo, photoRepo } from "../db/repositories";

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such album", params: { resource: "album" } });

const cleanName = (name: string): string => {
    const text = name.trim();
    if (!text) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "An album needs a name" });
    return text;
};

const toTimelinePhoto = (p: PhotoEntity): TimelinePhoto => ({ id: p.id, sha256: p.sha256, width: p.width, height: p.height, takenAt: p.takenAt.toISO()! });

class AlbumService {
    private async findAlbum(id: number): Promise<AlbumEntity> {
        const album = await albumRepo().findOneBy({ id });
        if (!album) throw notFound();
        return album;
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
        const count = await albumPhotoRepo().countBy({ albumId: album.id });
        const cover = (album.coverPhotoId ? await photoRepo().findOneBy({ id: album.coverPhotoId }) : null) ?? (await this.firstPhoto(album.id));
        return { id: album.id, name: album.name, count, cover: cover ? { id: cover.id, sha256: cover.sha256 } : null };
    }

    /** Every album by name. */
    async getAlbums(): Promise<AlbumSummary[]> {
        const albums = await albumRepo().find({ order: { name: "ASC" } });
        return Promise.all(albums.map((a) => this.summarize(a)));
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
    }

    /** Deletes the album only; its photos stay in the library. */
    async deleteAlbum(id: number): Promise<void> {
        const album = await this.findAlbum(id);
        await albumRepo().delete({ id: album.id });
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
    }

    /** Takes a photo out of an album (the photo stays in the library). A cover that leaves goes back to the default. */
    async removePhoto(id: number, photoId: number): Promise<void> {
        const album = await this.findAlbum(id);
        await albumPhotoRepo().delete({ albumId: album.id, photoId });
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
