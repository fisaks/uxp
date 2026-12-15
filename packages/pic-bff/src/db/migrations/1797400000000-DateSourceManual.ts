import { MigrationInterface, QueryRunner } from "typeorm";

/** A date set by hand in the app: takenAtSource gets the value `manual`. */
export class DateSourceManual1797400000000 implements MigrationInterface {
    name = "DateSourceManual1797400000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("ALTER TABLE `photos` MODIFY `takenAtSource` enum ('exif', 'filename', 'mtime', 'manual') NOT NULL");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("UPDATE `photos` SET `takenAtSource` = 'mtime' WHERE `takenAtSource` = 'manual'");
        await queryRunner.query("ALTER TABLE `photos` MODIFY `takenAtSource` enum ('exif', 'filename', 'mtime') NOT NULL");
    }
}
