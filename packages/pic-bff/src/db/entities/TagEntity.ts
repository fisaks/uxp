import { Column, Entity, Index, PrimaryGeneratedColumn } from "typeorm";

/** A flat label on photos. Names are unique, and the default collation makes that case insensitive. */
@Entity("tags")
@Index("IDX_TAGS_NAME", ["name"], { unique: true })
export class TagEntity {
    constructor(init?: Partial<TagEntity>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "varchar", length: 100 })
    name!: string;
}
