import { PhotoSearchDoc, PIC_SEARCH_INDEX } from "@pic/common";
import { LibrarySearch, meiliEnv, runAfterCommit, runBackgroundTask, SearchIndexSettings } from "@uxp/bff-common";
import path from "path";
import { AppDataSource } from "../db/typeorm.config";
import { In } from "typeorm";
import { albumPhotoRepo, photoRepo, photoTagRepo } from "../db/repositories";

/** In this order: a word in the caption or a tag counts for more than one in the folder name. */
const SETTINGS: SearchIndexSettings = {
    primaryKey: "id",
    searchableAttributes: ["caption", "tags", "albums", "folder", "cameraModel", "month", "year", "date"],
};

const namesByPhoto = (rows: { photoId: number; name: string }[]): Map<number, string[]> => {
    const byPhoto = new Map<number, string[]>();
    for (const { photoId, name } of rows) byPhoto.set(photoId, [...(byPhoto.get(photoId) ?? []), name]);
    return byPhoto;
};

/** The photos as search documents, read from the database, which is the truth. All the photos when no ids are given. */
const readDocs = (ids?: number[]): Promise<PhotoSearchDoc[]> =>
    runBackgroundTask(AppDataSource, async () => {
        const photos = await photoRepo().find({
            select: { id: true, relPath: true, caption: true, cameraModel: true, takenAt: true },
            where: ids && { id: In(ids) },
        });
        const tagQuery = photoTagRepo().createQueryBuilder("pt").innerJoin("pt.tag", "t").select(["pt.photoId AS photoId", "t.name AS name"]);
        const albumQuery = albumPhotoRepo().createQueryBuilder("ap").innerJoin("ap.album", "a").select(["ap.photoId AS photoId", "a.name AS name"]);
        const tags = namesByPhoto(await (ids ? tagQuery.where("pt.photoId IN (:...ids)", { ids }) : tagQuery).getRawMany());
        const albums = namesByPhoto(await (ids ? albumQuery.where("ap.photoId IN (:...ids)", { ids }) : albumQuery).getRawMany());
        return photos.map((p) => ({
            id: String(p.id),
            caption: p.caption ?? "",
            tags: tags.get(p.id) ?? [],
            albums: albums.get(p.id) ?? [],
            folder: path.dirname(p.relPath),
            cameraModel: p.cameraModel ?? "",
            year: p.takenAt.toFormat("yyyy"),
            month: p.takenAt.setLocale("en").toFormat("LLLL"),
            date: p.takenAt.toFormat("yyyy-MM-dd"),
        }));
    });

/** The search of the photos. The index is rebuilt in full at the start and after a scan; an edit of some photos only updates those (`updatePhotos`). */
export const photoSearch = new LibrarySearch(
    {
        app: "pic",
        index: PIC_SEARCH_INDEX,
        settings: SETTINGS,
        what: "photos",
        docs: () => readDocs(),
        docsFor: (ids) => readDocs(ids.map(Number)),
    },
    meiliEnv(),
);

/** Tells the search that these photos changed (caption, tags, albums, date). */
/** Queues a search update of these photos; inside a transaction it waits for the commit. */
export const updatePhotos = (photoIds: number[]) => runAfterCommit(() => photoSearch.update(photoIds.map(String)));
