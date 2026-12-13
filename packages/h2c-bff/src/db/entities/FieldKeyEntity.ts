// src/entities/FieldKeyEntity.ts
import { FieldKeyType } from "@h2c/common";
import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from "typeorm";

@Entity("field_keys")
@Unique(["type", "normalizedKey"])
export class FieldKeyEntity {
    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "varchar", nullable: false })
    type!: FieldKeyType;
   
    @Column({ type: "varchar", nullable: false })
    key!: string;

    @Column({ type: "varchar", nullable: false })
    normalizedKey!: string; 

    @CreateDateColumn({
        type: "timestamp",
        transformer: luxonTransformer,
    })
    createdAt!: DateTime;

}
