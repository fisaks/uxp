import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";
import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from "typeorm";

/**
 * Unified mute state for both blueprint and user schedules.
 * One row per muted schedule. Row is deleted when unmuted.
 */
@Entity({ name: "schedule_mute" })
@Index("IDX_SCHEDULE_MUTE_UNIQUE", ["blueprintIdentifier", "scheduleId"], { unique: true })
export class ScheduleMuteEntity {

    constructor(init?: Partial<ScheduleMuteEntity>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "varchar", length: 128, nullable: false })
    blueprintIdentifier!: string;

    @Column({ type: "varchar", length: 128, nullable: false })
    scheduleId!: string;

    /** Null = muted indefinitely. Non-null = muted until this timestamp. */
    @Column({ type: "timestamp", nullable: true, transformer: luxonTransformer })
    mutedUntil!: DateTime | null;

    @Column({ type: "varchar", length: 64, nullable: false })
    mutedBy!: string;

    @CreateDateColumn({ type: "timestamp", transformer: luxonTransformer })
    createdAt!: DateTime;

    @UpdateDateColumn({ type: "timestamp", update: false, transformer: luxonTransformer })
    updatedAt!: DateTime;
}
