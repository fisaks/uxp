import { HouseData, HouseDataVersion } from "@h2c/common";
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";

@Entity("house_versions")
@Index("IDX_HOUSE_VERSION_UUID", ["uuid"])
export class HouseVersionEntity {
    @PrimaryGeneratedColumn()
    id!: number; // used as the version number

    @Column({ type: "char", length: 36 })
    uuid!: string; // matches HouseEntity.uuid

    @Column({ type: "json", nullable: false })
    data!: HouseDataVersion;

    @CreateDateColumn({
        type: "timestamp",
        transformer: luxonTransformer,
    })
    createdAt!: DateTime;

    @Column({ type: "varchar", nullable: true })
    label?: string;
}
