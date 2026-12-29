import { getRequestContext } from "@uxp/bff-common";
import { AlbumEntity } from "./entities/AlbumEntity";
import { AlbumPhotoEntity } from "./entities/AlbumPhotoEntity";
import { FavoriteEntity } from "./entities/FavoriteEntity";
import { FlashbackEntity } from "./entities/FlashbackEntity";
import { FlashbackPhotoEntity } from "./entities/FlashbackPhotoEntity";
import { PicSettingsEntity } from "./entities/PicSettingsEntity";
import { PhotoEntity } from "./entities/PhotoEntity";
import { PhotoTagEntity } from "./entities/PhotoTagEntity";
import { TagEntity } from "./entities/TagEntity";

/** The photo repository of the current request (or background task), on its QueryRunner so transactions apply. */
export const photoRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(PhotoEntity);

export const favoriteRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(FavoriteEntity);

export const tagRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(TagEntity);

export const photoTagRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(PhotoTagEntity);

export const albumRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(AlbumEntity);

export const albumPhotoRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(AlbumPhotoEntity);

export const flashbackRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(FlashbackEntity);

export const flashbackPhotoRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(FlashbackPhotoEntity);

export const picSettingsRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(PicSettingsEntity);
