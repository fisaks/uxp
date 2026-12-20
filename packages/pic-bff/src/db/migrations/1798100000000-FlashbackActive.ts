import { MigrationInterface, QueryRunner } from "typeorm";

/** A Flashback is active or not (the one new photos go to) instead of open or saved; every project gets a name. */
export class FlashbackActive1798100000000 implements MigrationInterface {
    name = "FlashbackActive1798100000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `flashbacks` ADD `active` tinyint NOT NULL DEFAULT 0");
        await queryRunner.query("UPDATE `flashbacks` SET `active` = 1 WHERE `status` = 'open'");
        await queryRunner.query("UPDATE `flashbacks` SET `name` = CONCAT('Flashback ', DATE(`createdAt`)) WHERE `name` IS NULL");
        await queryRunner.query("DROP INDEX `IDX_FLASHBACKS_USER` ON `flashbacks`");
        await queryRunner.query("ALTER TABLE `flashbacks` DROP COLUMN `status`");
        await queryRunner.query("CREATE INDEX `IDX_FLASHBACKS_USER` ON `flashbacks` (`createdBy`, `active`)");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("DROP INDEX `IDX_FLASHBACKS_USER` ON `flashbacks`");
        await queryRunner.query("ALTER TABLE `flashbacks` ADD `status` enum ('open', 'saved') NOT NULL DEFAULT 'saved'");
        await queryRunner.query("UPDATE `flashbacks` SET `status` = 'open' WHERE `active` = 1");
        await queryRunner.query("ALTER TABLE `flashbacks` DROP COLUMN `active`");
        await queryRunner.query("CREATE INDEX `IDX_FLASHBACKS_USER` ON `flashbacks` (`createdBy`, `status`)");
    }
}
