import { MigrationInterface, QueryRunner } from "typeorm";

/** Adjust (brightness, contrast, warmth, sharpness): a JSON object with the settings the user chose. The file is not changed. */
export class PhotoAdjust1797900000000 implements MigrationInterface {
    name = "PhotoAdjust1797900000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` ADD `adjust` text NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` DROP COLUMN `adjust`");
    }
}
