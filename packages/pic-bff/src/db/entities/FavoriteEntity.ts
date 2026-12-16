import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { PhotoEntity } from "./PhotoEntity";

/** A photo a user marked with the heart. Per user: the row is user + photo. */
@Entity("favorites")
@Index("IDX_FAVORITES_PHOTO", ["photoId"])
export class FavoriteEntity {
    constructor(init?: Partial<FavoriteEntity>) {
        Object.assign(this, init);
    }

    /** The uuid of the user (Token.uuid). */
    @PrimaryColumn({ type: "varchar", length: 64 })
    userId!: string;

    @PrimaryColumn({ type: "int" })
    photoId!: number;

    @ManyToOne(() => PhotoEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "photoId", foreignKeyConstraintName: "FK_FAVORITES_PHOTO" })
    photo?: PhotoEntity;
}
