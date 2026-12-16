import { PhotoTag } from "./photo.type";
import { TimelinePhoto } from "./timeline.type";

/** An album and what the album list tile needs. `cover` is the chosen cover, else the first photo, null for an empty album. */
export type AlbumSummary = {
    id: number;
    name: string;
    count: number;
    cover: { id: number; sha256: string } | null;
};

/** An album with its photos, oldest first. `coverPhotoId` is the photo chosen as cover (null: the first photo). */
export type AlbumDetail = {
    album: PhotoTag & { coverPhotoId: number | null };
    photos: TimelinePhoto[];
};

export type AlbumIdParams = { id: number };
export type AlbumPhotoParams = { id: number; photoId: number };

export type AlbumNameRequest = { name: string };
export type AddAlbumPhotosRequest = { photoIds: number[] };
export type SetAlbumCoverRequest = { photoId: number };
