import { MigrationInterface, QueryRunner } from "typeorm";

/** The picture frame over a Flashback video: `border` on the project (JSON {shape, material, mat}; null = none). */
export class FlashbackBorder1798800000000 implements MigrationInterface {
    name = "FlashbackBorder1798800000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` ADD `border` text NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` DROP COLUMN `border`");
    }
}
