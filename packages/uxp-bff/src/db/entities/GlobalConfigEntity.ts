import { GlobalConfigData } from "@uxp/common";
import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";
import { BeforeInsert, Column, Entity, PrimaryColumn, UpdateDateColumn } from "typeorm";

@Entity("global_config")
export class GlobalConfigEntity {
    constructor(init?: Partial<Pick<GlobalConfigEntity, "config" | "updatedBy">>) {
        Object.assign(this, init);
    }

    @PrimaryColumn({ type: "int", default: 1 })
    id!: number;

    @Column({ type: "json" })
    config!: GlobalConfigData;

    @Column({ type: "varchar", length: 255 })
    updatedBy!: string;

    // update: false keeps the loaded value out of UPDATE statements, so the column's ON UPDATE CURRENT_TIMESTAMP sets it
    @UpdateDateColumn({ type: "timestamp", update: false, transformer: luxonTransformer })
    updatedAt!: DateTime;

    @BeforeInsert()
    setDefaults() {
        this.id = 1;
        if (!this.updatedBy) {
            this.updatedBy = "System";
        }
    }
}
