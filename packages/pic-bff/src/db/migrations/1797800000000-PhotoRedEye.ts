import { MigrationInterface, QueryRunner } from "typeorm";

/** Red-eye fixes: a JSON list of spots the user tapped. The file is not changed. */
export class PhotoRedEye1797800000000 implements MigrationInterface {
    name = "PhotoRedEye1797800000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` ADD `redEye` text NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` DROP COLUMN `redEye`");
    }
}
