import { MigrationInterface, QueryRunner } from "typeorm";

/** How a photo is framed in a Flashback: the whole photo ("fit") or the 16:9 cut around a focus point. */
export class FlashbackPhotoFraming1798300000000 implements MigrationInterface {
    name = "FlashbackPhotoFraming1798300000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashback_photos` ADD `fit` tinyint NOT NULL DEFAULT 0, ADD `focusX` double NULL, ADD `focusY` double NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashback_photos` DROP COLUMN `focusY`, DROP COLUMN `focusX`, DROP COLUMN `fit`");
    }
}
