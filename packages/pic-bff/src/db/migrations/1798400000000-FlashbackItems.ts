import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Cards in a Flashback: `flashback_photos` rows become items. A row gets its own id (the old rows are numbered), a card is a row without a photo
 * (`photoId` null, text in `card`). A photo is still there once per Flashback (unique key; MySQL allows many NULLs in it). Flashbacks get a `style`.
 */
export class FlashbackItems1798400000000 implements MigrationInterface {
    name = "FlashbackItems1798400000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        // The foreign key on flashbackId is covered by IDX_FLASHBACK_PHOTOS_ORDER (flashbackId, position), the one on photoId by IDX_FLASHBACK_PHOTOS_PHOTO.
        await queryRunner.query("ALTER TABLE `flashback_photos` DROP PRIMARY KEY, ADD `id` int NOT NULL AUTO_INCREMENT, ADD PRIMARY KEY (`id`)");
        await queryRunner.query("ALTER TABLE `flashback_photos` ADD UNIQUE INDEX `UQ_FLASHBACK_PHOTOS_PHOTO` (`flashbackId`, `photoId`)");
        await queryRunner.query("ALTER TABLE `flashback_photos` MODIFY `photoId` int NULL, ADD `card` text NULL");
        await queryRunner.query("ALTER TABLE `flashbacks` ADD `style` varchar(20) NULL");
    }

    /** Works while there are no cards (a card row has no photo and cannot go back into the old table). */
    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` DROP COLUMN `style`");
        await queryRunner.query("DELETE FROM `flashback_photos` WHERE `photoId` IS NULL");
        await queryRunner.query("ALTER TABLE `flashback_photos` DROP COLUMN `card`, MODIFY `photoId` int NOT NULL");
        await queryRunner.query("ALTER TABLE `flashback_photos` DROP INDEX `UQ_FLASHBACK_PHOTOS_PHOTO`");
        await queryRunner.query("ALTER TABLE `flashback_photos` DROP PRIMARY KEY, DROP COLUMN `id`, ADD PRIMARY KEY (`flashbackId`, `photoId`)");
    }
}
