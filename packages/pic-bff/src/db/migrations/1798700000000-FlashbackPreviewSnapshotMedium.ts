import { MigrationInterface, QueryRunner } from "typeorm";

/** The preview snapshot now holds framing and captions per photo: a long Flashback does not fit in `text` (64 KB). */
export class FlashbackPreviewSnapshotMedium1798700000000 implements MigrationInterface {
    name = "FlashbackPreviewSnapshotMedium1798700000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` MODIFY `previewSnapshot` mediumtext NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` MODIFY `previewSnapshot` text NULL");
    }
}
