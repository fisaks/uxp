import { MigrationInterface, QueryRunner } from "typeorm";

/** Text over a photo in a Flashback: `caption` on the photo's row (JSON {text, position}; null = none). */
export class FlashbackPhotoCaption1798600000000 implements MigrationInterface {
    name = "FlashbackPhotoCaption1798600000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashback_photos` ADD `caption` text NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashback_photos` DROP COLUMN `caption`");
    }
}
