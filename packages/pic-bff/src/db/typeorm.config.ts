/* global __filename */
import "reflect-metadata";
import { DataSource } from "typeorm";
import "../env";

const isCompiled = __filename.includes("dist");

export const AppDataSource = new DataSource({
    type: "mysql",
    host: process.env.DATABASE_HOST,
    port: parseInt(process.env.DATABASE_PORT || "3306", 10),
    username: process.env.MYSQL_PIC_USER,
    password: process.env.MYSQL_PIC_PASSWORD,
    database: process.env.MYSQL_PIC_DATABASE,
    synchronize: false, // Schema changes are made by migrations
    logging: false,
    entities: [isCompiled ? "dist/db/entities/**/*.js" : "src/db/entities/**/*.ts"],
    migrations: [isCompiled ? "dist/db/migrations/**/*.js" : "src/db/migrations/**/*.ts"],
    extra: {
        connectionLimit: 10,
        // mysql2 3.26 refuses to fetch the server key over a plain connection
        allowPublicKeyRetrieval: true,
    },
});
