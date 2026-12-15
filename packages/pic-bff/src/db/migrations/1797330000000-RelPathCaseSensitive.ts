import { MigrationInterface, QueryRunner } from "typeorm";

/** File names are case sensitive: `107_0729.jpg` and `107_0729.JPG` are two photos. */
export class RelPathCaseSensitive1797330000000 implements MigrationInterface {
    name = "RelPathCaseSensitive1797330000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` MODIFY `relPath` varchar(700) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` MODIFY `relPath` varchar(700) NOT NULL");
    }
}
