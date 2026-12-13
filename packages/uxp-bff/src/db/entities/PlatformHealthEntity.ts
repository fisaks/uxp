import { HealthSeverity, UxpHealthId } from "@uxp/common";
import { DateTime } from "luxon";
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from "typeorm";

// TypeORM calls the transformer's from() with three kinds of value: a Date from mysql2 (TIMESTAMP columns are Dates, not strings), a
// string, and the DateTime itself when it merges the generated updatedAt back into the entity after a save. DateTime.fromSQL() of
// anything but a string is an invalid DateTime whose toSQL() is null, which made updates fail with "Column 'updatedAt' cannot be null".
const fromDb = (value: Date | string | DateTime | null): DateTime | null => {
    if (!value) return null;
    if (value instanceof DateTime) return value;
    return value instanceof Date ? DateTime.fromJSDate(value) : DateTime.fromSQL(value);
};

// Only converts: null and undefined pass through (so a query can ask for NULL, and an insert leaves the column to its DEFAULT)
const toDb = (value: DateTime | string | null | undefined): string | null | undefined =>
    value instanceof DateTime ? value.toSQL() : value;

@Entity("platform_health")
@Unique(["key"])
export class PlatformHealthEntity {
    constructor(init?: Partial<Pick<PlatformHealthEntity, "key" | "severity" | "message" | "details" | "source" | "notifiedSeverity">>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "varchar", length: 100 })
    key!: UxpHealthId;

    @Column({ type: "enum", enum: ["ok", "warn", "error"] })
    severity!: HealthSeverity;

    @Column({ type: "varchar", length: 500 })
    message!: string;

    @Column({ type: "json", nullable: true })
    details!: Record<string, unknown> | null;

    @Column({ type: "varchar", length: 100 })
    source!: string;

    @Column({ type: "enum", enum: ["ok", "warn", "error"], nullable: true, name: "notified_severity" })
    notifiedSeverity!: HealthSeverity | null;

    // update: false keeps the loaded value out of UPDATE statements, so the column's ON UPDATE CURRENT_TIMESTAMP sets it
    // update: false keeps the loaded value out of UPDATE statements, so the column's ON UPDATE CURRENT_TIMESTAMP sets it
    @UpdateDateColumn({ type: "timestamp", update: false, transformer: { from: fromDb, to: toDb } })
    updatedAt!: DateTime;

    @CreateDateColumn({ type: "timestamp", transformer: { from: fromDb, to: toDb } })
    createdAt!: DateTime;
}
