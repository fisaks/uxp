import { getRequestContext } from "@uxp/bff-common";
import { FavoriteEntity } from "./entities/FavoriteEntity";
import { PhotoEntity } from "./entities/PhotoEntity";
import { PhotoTagEntity } from "./entities/PhotoTagEntity";
import { TagEntity } from "./entities/TagEntity";

/** The photo repository of the current request (or background task), on its QueryRunner so transactions apply. */
export const photoRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(PhotoEntity);

export const favoriteRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(FavoriteEntity);

export const tagRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(TagEntity);

export const photoTagRepo = () => getRequestContext(true).queryRunner!.manager.getRepository(PhotoTagEntity);
