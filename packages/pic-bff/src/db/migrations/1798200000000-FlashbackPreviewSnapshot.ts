import { MigrationInterface, QueryRunner } from "typeorm";

/** What the last preview was made from (photo order, songs, seconds per photo, seed), so the project can go back to it. */
export class FlashbackPreviewSnapshot1798200000000 implements MigrationInterface {
    name = "FlashbackPreviewSnapshot1798200000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` ADD `previewSnapshot` text NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` DROP COLUMN `previewSnapshot`");
    }
}
