import { PhotoTag, TagCount, TimelinePhoto } from "@pic/common";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { In } from "typeorm";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { PhotoTagEntity } from "../db/entities/PhotoTagEntity";
import { photoRepo, photoTagRepo, tagRepo } from "../db/repositories";
import { updatePhotos } from "./photo-search";

class TagService {
    async getPhotoTags(photoId: number): Promise<PhotoTag[]> {
        return photoTagRepo()
            .createQueryBuilder("pt")
            .innerJoin("pt.tag", "t")
            .select(["t.id AS id", "t.name AS name"])
            .where("pt.photoId = :photoId", { photoId })
            .orderBy("t.name", "ASC")
            .getRawMany<PhotoTag>();
    }

    /** Puts a tag on a photo, creating the tag when its name is new (names are unique, case does not matter). Adding twice is fine. */
    async addTag(photoId: number, name: string): Promise<PhotoTag> {
        return (await this.addTagsToPhotos([photoId], [name]))[0];
    }

    /** Puts several tags on many photos at once; one search update for the lot. Returns the tags in the order of `names`. */
    async addTagsToPhotos(photoIds: number[], names: string[]): Promise<PhotoTag[]> {
        const texts = [...new Set(names.map((n) => n.trim()))];
        if (!texts.length || texts.some((t) => !t)) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "A tag needs a name" });
        const found = await photoRepo().count({ where: { id: In(photoIds) } });
        if (found !== photoIds.length) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such photo", params: { resource: "photo" } });
        }
        const tags: PhotoTag[] = [];
        for (const text of texts) {
            let tag = await tagRepo().findOneBy({ name: text });
            if (!tag) {
                await tagRepo().upsert({ name: text }, ["name"]);
                tag = await tagRepo().findOneByOrFail({ name: text });
            }
            const tagId = tag.id;
            await photoTagRepo().upsert(
                photoIds.map((photoId) => ({ photoId, tagId })),
                ["photoId", "tagId"],
            );
            tags.push({ id: tag.id, name: tag.name });
        }
        updatePhotos(photoIds);
        return tags;
    }

    /** Takes a tag off a photo. A tag nobody carries any more is deleted, so the tag list holds no dead names. */
    async removeTag(photoId: number, tagId: number): Promise<void> {
        await photoTagRepo().delete({ photoId, tagId });
        if (!(await photoTagRepo().existsBy({ tagId }))) await tagRepo().delete({ id: tagId });
        updatePhotos([photoId]);
    }

    /** Takes one tag off many photos; the tag goes when the last photo does. */
    async removeTagFromPhotos(tagId: number, photoIds: number[]): Promise<void> {
        await photoTagRepo().delete({ tagId, photoId: In(photoIds) });
        if (!(await photoTagRepo().existsBy({ tagId }))) await tagRepo().delete({ id: tagId });
        updatePhotos(photoIds);
    }

    /** Every tag in use with its photo count and a cover: the first photo by date. */
    private async findTag(id: number) {
        const tag = await tagRepo().findOneBy({ id });
        if (!tag) throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such tag", params: { resource: "tag" } });
        return tag;
    }

    private async photoIdsOf(tagId: number): Promise<number[]> {
        return (await photoTagRepo().find({ select: { photoId: true }, where: { tagId } })).map((r) => r.photoId);
    }

    /** Renames a tag. A name another tag already has (case does not matter) is a conflict; the UI offers a merge instead. */
    async renameTag(id: number, name: string): Promise<void> {
        const tag = await this.findTag(id);
        const text = name.trim();
        if (!text) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "A tag needs a name" });
        const other = await tagRepo().findOneBy({ name: text });
        if (other && other.id !== tag.id) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "There is a tag with that name already", params: { name: text } });
        }
        await tagRepo().update({ id: tag.id }, { name: text });
        updatePhotos(await this.photoIdsOf(tag.id));
    }

    /** Deletes a tag and takes it off all its photos (the links follow the tag). */
    async deleteTag(id: number): Promise<void> {
        const tag = await this.findTag(id);
        const photoIds = await this.photoIdsOf(tag.id);
        await tagRepo().delete({ id: tag.id });
        updatePhotos(photoIds);
    }

    /** Moves all photos of a tag to another tag (photos with both keep one link) and deletes the first tag. */
    async mergeTag(id: number, targetId: number): Promise<void> {
        if (id === targetId) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "A tag cannot be merged into itself" });
        const source = await this.findTag(id);
        const target = await this.findTag(targetId);
        const photoIds = await this.photoIdsOf(source.id);
        if (photoIds.length) {
            await photoTagRepo().upsert(
                photoIds.map((photoId) => ({ photoId, tagId: target.id })),
                ["photoId", "tagId"],
            );
        }
        await tagRepo().delete({ id: source.id });
        updatePhotos(photoIds);
    }

    async getTags(): Promise<TagCount[]> {
        const rows = await tagRepo()
            .createQueryBuilder("t")
            .innerJoin(PhotoTagEntity, "pt", "pt.tagId = t.id")
            .innerJoin(PhotoEntity, "p", "p.id = pt.photoId AND p.deletedAt IS NULL") // a tag on trashed photos only is not listed
            .select(["t.id AS id", "t.name AS name", "COUNT(*) AS count"])
            .groupBy("t.id")
            .addGroupBy("t.name")
            .orderBy("t.name", "ASC")
            .getRawMany<{ id: number; name: string; count: string }>();
        const covers = await Promise.all(rows.map((r) => this.firstPhoto(Number(r.id))));
        return rows.map((r, i) => ({ id: Number(r.id), name: r.name, count: Number(r.count), cover: { id: covers[i].id, sha256: covers[i].sha256 } }));
    }

    private async firstPhoto(tagId: number): Promise<PhotoEntity> {
        return photoRepo()
            .createQueryBuilder("p")
            .innerJoin(PhotoTagEntity, "pt", "pt.photoId = p.id AND pt.tagId = :tagId", { tagId })
            .orderBy("p.takenAt", "ASC")
            .addOrderBy("p.id", "ASC")
            .limit(1)
            .getOneOrFail();
    }

    /** The photos with one tag, oldest first. */
    async getTaggedPhotos(tagId: number): Promise<{ tag: PhotoTag; photos: TimelinePhoto[] }> {
        const tag = await tagRepo().findOneBy({ id: tagId });
        if (!tag) throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such tag", params: { resource: "tag" } });
        const photos: PhotoEntity[] = await photoRepo()
            .createQueryBuilder("p")
            .innerJoin(PhotoTagEntity, "pt", "pt.photoId = p.id AND pt.tagId = :tagId", { tagId })
            .orderBy("p.takenAt", "ASC")
            .addOrderBy("p.id", "ASC")
            .getMany();
        return {
            tag: { id: tag.id, name: tag.name },
            photos: photos.map((p) => ({ id: p.id, sha256: p.sha256, width: p.width, height: p.height, takenAt: p.takenAt.toISO()! })),
        };
    }
}

export const tagService = new TagService();
