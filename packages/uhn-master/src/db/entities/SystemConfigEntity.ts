import { UhnLogLevel, UhnRuntimeMode } from "@uhn/common";
import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";
import {
    Column,
    CreateDateColumn,
    Entity,
    PrimaryColumn,
    UpdateDateColumn,
} from "typeorm";


@Entity({ name: "system_config" })
export class SystemConfigEntity {

    constructor(init?: Partial<Pick<SystemConfigEntity,  "runtimeMode" | "logLevel" | "debugPort" | "latitude" | "longitude">>) {
        Object.assign(this, init);
    }
    /**
     * Always exactly one row with id = 1
     */
    @PrimaryColumn({ type: "int" })
    id!: number;

    @Column({
        type: "enum",
        enum: ['normal', 'debug'],
        default: "normal",
    })
    runtimeMode!: UhnRuntimeMode;
    @Column({
        type: "enum",
        enum: ['error', 'warn', 'info', 'debug', 'trace'],
        default: "info",
    })
    logLevel!: UhnLogLevel;

    @Column({ type: "int", default: 9250 })
    debugPort!: number;

    @Column({ type: "decimal", precision: 10, scale: 7, nullable: true })
    latitude!: number | null;

    @Column({ type: "decimal", precision: 10, scale: 7, nullable: true })
    longitude!: number | null;

    @UpdateDateColumn({
        type: "timestamp", update: false,
        transformer: luxonTransformer,
    })
    updatedAt!: DateTime;

    @CreateDateColumn({
        type: "timestamp",
        transformer: luxonTransformer,
    })
    createdAt!: DateTime;

}
