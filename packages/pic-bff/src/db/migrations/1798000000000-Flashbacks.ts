import { MigrationInterface, QueryRunner } from "typeorm";

/** Flashback projects (photos in order, songs, settings). Link rows follow their project or photo when it is deleted. */
export class Flashbacks1798000000000 implements MigrationInterface {
    name = 'Flashbacks1798000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`flashbacks\` (\`id\` int NOT NULL AUTO_INCREMENT, \`createdBy\` varchar(64) NOT NULL, \`name\` varchar(200) NULL, \`status\` enum ('open', 'saved') NOT NULL DEFAULT 'open', \`slotSec\` double NULL, \`seed\` int UNSIGNED NOT NULL, \`songs\` text NOT NULL, \`outputHeight\` smallint UNSIGNED NOT NULL DEFAULT '1080', \`vidClipId\` varchar(64) NULL, \`renderedSettingsHash\` char(64) NULL, \`previewSettingsHash\` char(64) NULL, \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_FLASHBACKS_USER\` (\`createdBy\`, \`status\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`flashback_photos\` (\`flashbackId\` int NOT NULL, \`photoId\` int NOT NULL, \`position\` int NOT NULL, INDEX \`IDX_FLASHBACK_PHOTOS_PHOTO\` (\`photoId\`), INDEX \`IDX_FLASHBACK_PHOTOS_ORDER\` (\`flashbackId\`, \`position\`), PRIMARY KEY (\`flashbackId\`, \`photoId\`)) ENGINE=InnoDB`);
        await queryRunner.query(`ALTER TABLE \`flashback_photos\` ADD CONSTRAINT \`FK_FLASHBACK_PHOTOS_FLASHBACK\` FOREIGN KEY (\`flashbackId\`) REFERENCES \`flashbacks\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE \`flashback_photos\` ADD CONSTRAINT \`FK_FLASHBACK_PHOTOS_PHOTO\` FOREIGN KEY (\`photoId\`) REFERENCES \`photos\`(\`id\`) ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE \`flashback_photos\` DROP FOREIGN KEY \`FK_FLASHBACK_PHOTOS_PHOTO\``);
        await queryRunner.query(`ALTER TABLE \`flashback_photos\` DROP FOREIGN KEY \`FK_FLASHBACK_PHOTOS_FLASHBACK\``);
        await queryRunner.query(`DROP INDEX \`IDX_FLASHBACK_PHOTOS_ORDER\` ON \`flashback_photos\``);
        await queryRunner.query(`DROP INDEX \`IDX_FLASHBACK_PHOTOS_PHOTO\` ON \`flashback_photos\``);
        await queryRunner.query(`DROP TABLE \`flashback_photos\``);
        await queryRunner.query(`DROP INDEX \`IDX_FLASHBACKS_USER\` ON \`flashbacks\``);
        await queryRunner.query(`DROP TABLE \`flashbacks\``);
    }

}
