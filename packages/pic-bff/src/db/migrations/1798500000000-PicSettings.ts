import { MigrationInterface, QueryRunner } from "typeorm";

/** Settings of the whole install (one row): the text of the end card of a Flashback, one for the whole install. */
export class PicSettings1798500000000 implements MigrationInterface {
    name = "PicSettings1798500000000";

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("CREATE TABLE `pic_settings` (`id` int NOT NULL, `endCardTitle` varchar(200) NULL, `endCardSubline` varchar(200) NULL, PRIMARY KEY (`id`)) ENGINE=InnoDB");
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query("DROP TABLE `pic_settings`");
    }
}
