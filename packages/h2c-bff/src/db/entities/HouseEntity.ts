import { HouseData } from "@h2c/common";
import { Column, CreateDateColumn, DeleteDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn, VersionColumn } from "typeorm";
import { v4 as uuidv4 } from "uuid";

import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";

@Entity("houses")
export class HouseEntity {
    constructor(init?: Partial<HouseEntity>) {
        Object.assign(this, init);
        if (!this.uuid) {
            this.uuid = uuidv4();
        }
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "char", length: 36, unique: true })
    uuid!: string;

    @Column({ type: "json", nullable: false })
    data!: HouseData;

    @Column({ type: "boolean", default: false })
    removed!: boolean;

    @CreateDateColumn({
        type: "timestamp",
        transformer: luxonTransformer,
    })
    createdAt!: DateTime;

    @UpdateDateColumn({
        type: "timestamp", update: false,
        transformer: luxonTransformer,
    })
    updatedAt!: DateTime;

    @DeleteDateColumn({
        type: "timestamp",
        transformer: luxonTransformer,
    })
    removedAt?: DateTime;

    // Optimistic locking
    @VersionColumn()
    version!: number;
}
