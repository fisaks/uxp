import { MigrationInterface, QueryRunner } from "typeorm";

/** Trash: a photo with deletedAt set is soft deleted. The index serves the purge job (oldest first). */
export class PhotoTrash1797600000000 implements MigrationInterface {
    name = "PhotoTrash1797600000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` ADD `deletedAt` timestamp NULL");
        await queryRunner.query("CREATE INDEX `IDX_PHOTOS_DELETED_AT` ON `photos` (`deletedAt`)");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("DROP INDEX `IDX_PHOTOS_DELETED_AT` ON `photos`");
        await queryRunner.query("ALTER TABLE `photos` DROP COLUMN `deletedAt`");
    }
}
