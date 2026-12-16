import { luxonTransformer } from "@uxp/bff-common";
import { DateTime } from "luxon";
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from "typeorm";
import { PhotoEntity } from "./PhotoEntity";

/** A manual collection of photos. Shared by all users. */
@Entity("albums")
export class AlbumEntity {
    constructor(init?: Partial<AlbumEntity>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "varchar", length: 200 })
    name!: string;

    /** The photo shown as the album tile. Null: the first photo of the album. Set to null when that photo is deleted. */
    @Column({ type: "int", nullable: true })
    coverPhotoId!: number | null;

    @ManyToOne(() => PhotoEntity, { onDelete: "SET NULL", nullable: true })
    @JoinColumn({ name: "coverPhotoId", foreignKeyConstraintName: "FK_ALBUMS_COVER" })
    cover?: PhotoEntity | null;

    @CreateDateColumn({ type: "timestamp", transformer: luxonTransformer })
    createdAt!: DateTime;
}
