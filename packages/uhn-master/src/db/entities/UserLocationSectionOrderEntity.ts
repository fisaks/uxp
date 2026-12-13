import { DateTime } from 'luxon';
import { luxonTransformer } from '@uxp/bff-common';
import {
    Column,
    CreateDateColumn,
    Entity,
    Index,
    PrimaryGeneratedColumn,
    UpdateDateColumn,
} from 'typeorm';

@Entity({ name: 'user_location_section_order' })
@Index("IDX_USER_LOC_SECTION_ORDER_UNIQUE", ["blueprintIdentifier", "username"], { unique: true })
export class UserLocationSectionOrderEntity {

    constructor(init?: Partial<UserLocationSectionOrderEntity>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: 'varchar', length: 128, nullable: false })
    blueprintIdentifier!: string;

    @Column({ type: 'varchar', length: 64, nullable: false })
    username!: string;

    @Column({ type: 'json', nullable: false })
    locationIds!: string[];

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
}
