import { MigrationInterface, QueryRunner } from "typeorm";

/** Caption on photos, tags, albums and per-user favorites. Link rows follow their photo, tag or album when it is deleted. */
export class TagsAlbumsFavorites1797500000000 implements MigrationInterface {
    name = "TagsAlbumsFavorites1797500000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` ADD `caption` text NULL");
        await queryRunner.query("CREATE TABLE `tags` (`id` int NOT NULL AUTO_INCREMENT, `name` varchar(100) NOT NULL, UNIQUE INDEX `IDX_TAGS_NAME` (`name`), PRIMARY KEY (`id`)) ENGINE=InnoDB");
        await queryRunner.query("CREATE TABLE `photo_tags` (`photoId` int NOT NULL, `tagId` int NOT NULL, INDEX `IDX_PHOTO_TAGS_TAG` (`tagId`, `photoId`), PRIMARY KEY (`photoId`, `tagId`), CONSTRAINT `FK_PHOTO_TAGS_PHOTO` FOREIGN KEY (`photoId`) REFERENCES `photos` (`id`) ON DELETE CASCADE, CONSTRAINT `FK_PHOTO_TAGS_TAG` FOREIGN KEY (`tagId`) REFERENCES `tags` (`id`) ON DELETE CASCADE) ENGINE=InnoDB");
        await queryRunner.query("CREATE TABLE `albums` (`id` int NOT NULL AUTO_INCREMENT, `name` varchar(200) NOT NULL, `coverPhotoId` int NULL, `createdAt` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), PRIMARY KEY (`id`), CONSTRAINT `FK_ALBUMS_COVER` FOREIGN KEY (`coverPhotoId`) REFERENCES `photos` (`id`) ON DELETE SET NULL) ENGINE=InnoDB");
        await queryRunner.query("CREATE TABLE `album_photos` (`albumId` int NOT NULL, `photoId` int NOT NULL, `addedAt` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), INDEX `IDX_ALBUM_PHOTOS_PHOTO` (`photoId`), PRIMARY KEY (`albumId`, `photoId`), CONSTRAINT `FK_ALBUM_PHOTOS_ALBUM` FOREIGN KEY (`albumId`) REFERENCES `albums` (`id`) ON DELETE CASCADE, CONSTRAINT `FK_ALBUM_PHOTOS_PHOTO` FOREIGN KEY (`photoId`) REFERENCES `photos` (`id`) ON DELETE CASCADE) ENGINE=InnoDB");
        await queryRunner.query("CREATE TABLE `favorites` (`userId` varchar(64) NOT NULL, `photoId` int NOT NULL, INDEX `IDX_FAVORITES_PHOTO` (`photoId`), PRIMARY KEY (`userId`, `photoId`), CONSTRAINT `FK_FAVORITES_PHOTO` FOREIGN KEY (`photoId`) REFERENCES `photos` (`id`) ON DELETE CASCADE) ENGINE=InnoDB");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("DROP TABLE `favorites`");
        await queryRunner.query("DROP TABLE `album_photos`");
        await queryRunner.query("DROP TABLE `albums`");
        await queryRunner.query("DROP TABLE `photo_tags`");
        await queryRunner.query("DROP TABLE `tags`");
        await queryRunner.query("ALTER TABLE `photos` DROP COLUMN `caption`");
    }
}
