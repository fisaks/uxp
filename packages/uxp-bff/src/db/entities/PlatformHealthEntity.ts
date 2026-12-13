import { HealthSeverity, UxpHealthId } from "@uxp/common";
import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from "typeorm";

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
    @UpdateDateColumn({ type: "timestamp", update: false, transformer: luxonTransformer })
    updatedAt!: DateTime;

    @CreateDateColumn({ type: "timestamp", transformer: luxonTransformer })
    createdAt!: DateTime;
}
