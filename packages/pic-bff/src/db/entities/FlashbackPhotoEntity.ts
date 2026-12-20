import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { FlashbackEntity } from "./FlashbackEntity";
import { PhotoEntity } from "./PhotoEntity";

/** A photo in a Flashback, at `position` (0 first). The rows go when the project or the photo is deleted (foreign keys in the migration). */
@Entity("flashback_photos")
@Index("IDX_FLASHBACK_PHOTOS_ORDER", ["flashbackId", "position"])
@Index("IDX_FLASHBACK_PHOTOS_PHOTO", ["photoId"])
export class FlashbackPhotoEntity {
    constructor(init?: Partial<FlashbackPhotoEntity>) {
        Object.assign(this, init);
    }

    @PrimaryColumn({ type: "int" })
    flashbackId!: number;

    @ManyToOne(() => FlashbackEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "flashbackId", foreignKeyConstraintName: "FK_FLASHBACK_PHOTOS_FLASHBACK" })
    flashback?: FlashbackEntity;

    @PrimaryColumn({ type: "int" })
    photoId!: number;

    @ManyToOne(() => PhotoEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "photoId", foreignKeyConstraintName: "FK_FLASHBACK_PHOTOS_PHOTO" })
    photo?: PhotoEntity;

    @Column({ type: "int" })
    position!: number;
}
