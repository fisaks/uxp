import { MigrationInterface, QueryRunner } from "typeorm";

/** Rotate: the turn (degrees clockwise: 0, 90, 180, 270) the user gave a photo on top of its EXIF orientation. The file is not changed. */
export class PhotoRotation1797700000000 implements MigrationInterface {
    name = "PhotoRotation1797700000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` ADD `rotation` smallint unsigned NOT NULL DEFAULT 0");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` DROP COLUMN `rotation`");
    }
}
