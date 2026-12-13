import { BlueprintStatus } from '@uhn/common';
import { DateTime } from 'luxon';
import { luxonTransformer } from '@uxp/bff-common';
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from "typeorm";
import { BlueprintEntity } from "./BlueprintEntity";


@Entity({ name: 'blueprint_activation' })
@Index("IDX_BLUEPRINT_ACTIVATION_BLUEPRINT_ID", ["blueprint"])
export class BlueprintActivationEntity {
    @PrimaryGeneratedColumn()
    id!: number;

    constructor(init?: Partial<BlueprintActivationEntity>) {
        Object.assign(this, init);
    }

    @ManyToOne(() => BlueprintEntity, { nullable: false, onDelete: "CASCADE" })
    @JoinColumn({ name: 'blueprint_id' })
    blueprint!: BlueprintEntity;

    @Column({
        type: 'datetime',
        transformer: luxonTransformer,
        nullable: false
    })
    activatedAt!: DateTime;

    @Column({
        type: 'datetime',
        transformer: luxonTransformer,
        nullable: true
    })
    deactivatedAt?: DateTime | null;

    @Column({
        type: 'enum',
        enum: ['idle', 'extracted', 'compiled'],
        nullable: false,
    })
    status!: BlueprintStatus;

    @Column({ type: 'varchar', length: 64, nullable: true })
    activatedBy?: string;

    @Column({ type: 'varchar', length: 64, nullable: true })
    deactivatedBy?: string;

}
