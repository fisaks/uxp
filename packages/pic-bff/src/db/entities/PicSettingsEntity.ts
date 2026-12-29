import { Column, Entity, PrimaryColumn } from "typeorm";

/** Settings of the whole PIC install, one row (id 1). A text that is null is not set by an admin: the default is used. */
@Entity("pic_settings")
export class PicSettingsEntity {
    constructor(init?: Partial<PicSettingsEntity>) {
        Object.assign(this, init);
    }

    @PrimaryColumn({ type: "int" })
    id!: number;

    /** Title template of the end card of a Flashback ({name}, {date}); null: not set by an admin, the default is used. */
    @Column({ type: "varchar", length: 200, nullable: true })
    endCardTitle!: string | null;

    @Column({ type: "varchar", length: 200, nullable: true })
    endCardSubline!: string | null;
}
