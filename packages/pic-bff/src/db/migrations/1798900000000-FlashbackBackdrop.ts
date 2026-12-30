import { MigrationInterface, QueryRunner } from "typeorm";

/** What fills the area outside a Flashback's frame: `backdrop` on the project (JSON {id, front}; null = none). */
export class FlashbackBackdrop1798900000000 implements MigrationInterface {
    name = "FlashbackBackdrop1798900000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` ADD `backdrop` text NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` DROP COLUMN `backdrop`");
    }
}
