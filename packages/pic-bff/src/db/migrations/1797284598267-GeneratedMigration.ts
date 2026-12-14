import { MigrationInterface, QueryRunner } from "typeorm";

export class GeneratedMigration1797284598267 implements MigrationInterface {
    name = 'GeneratedMigration1797284598267'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`photos\` (\`id\` int NOT NULL AUTO_INCREMENT, \`relPath\` varchar(700) NOT NULL, \`size\` int UNSIGNED NOT NULL, \`fileMtimeMs\` double NOT NULL, \`sha256\` char(64) NOT NULL, \`mimeType\` varchar(50) NOT NULL, \`width\` int UNSIGNED NULL, \`height\` int UNSIGNED NULL, \`takenAt\` datetime NOT NULL, \`takenAtSource\` enum ('exif', 'filename', 'mtime') NOT NULL, \`cameraModel\` varchar(100) NULL, \`createdAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), \`updatedAt\` timestamp(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6), INDEX \`IDX_PHOTOS_SHA256\` (\`sha256\`), INDEX \`IDX_PHOTOS_TAKEN_AT\` (\`takenAt\`, \`id\`), UNIQUE INDEX \`IDX_fd6747ef9200a277fd28f71f8f\` (\`relPath\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX \`IDX_fd6747ef9200a277fd28f71f8f\` ON \`photos\``);
        await queryRunner.query(`DROP INDEX \`IDX_PHOTOS_TAKEN_AT\` ON \`photos\``);
        await queryRunner.query(`DROP INDEX \`IDX_PHOTOS_SHA256\` ON \`photos\``);
        await queryRunner.query(`DROP TABLE \`photos\``);
    }

}
