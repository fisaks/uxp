import { FlashbackCaption, FlashbackCard } from "@pic/common";
import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn, Unique } from "typeorm";
import { FlashbackEntity } from "./FlashbackEntity";
import { PhotoEntity } from "./PhotoEntity";

/**
 * An item of a Flashback, at `position` (0 first): a photo (`photoId`, once per Flashback) or a card (`card`, no photo). The rows go when the project or the photo is deleted (foreign keys in the migration). The table keeps its old name. */
@Entity("flashback_photos")
@Index("IDX_FLASHBACK_PHOTOS_ORDER", ["flashbackId", "position"])
@Index("IDX_FLASHBACK_PHOTOS_PHOTO", ["photoId"])
@Unique("UQ_FLASHBACK_PHOTOS_PHOTO", ["flashbackId", "photoId"])
export class FlashbackPhotoEntity {
    constructor(init?: Partial<FlashbackPhotoEntity>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "int" })
    flashbackId!: number;

    @ManyToOne(() => FlashbackEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "flashbackId", foreignKeyConstraintName: "FK_FLASHBACK_PHOTOS_FLASHBACK" })
    flashback?: FlashbackEntity;

    /** Null for a card. */
    @Column({ type: "int", nullable: true })
    photoId!: number | null;

    @ManyToOne(() => PhotoEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "photoId", foreignKeyConstraintName: "FK_FLASHBACK_PHOTOS_PHOTO" })
    photo?: PhotoEntity;

    /** The text of a card; null for a photo. */
    @Column({ type: "simple-json", nullable: true })
    card!: FlashbackCard | null;

    @Column({ type: "int" })
    position!: number;

    /** The whole photo on a blurred copy of itself instead of cut to 16:9. */
    @Column({ type: "boolean", default: false })
    fit!: boolean;

    /** Where the 16:9 cut is centred, as fractions of the shown photo; null = the centre. */
    @Column({ type: "double", nullable: true })
    focusX!: number | null;

    @Column({ type: "double", nullable: true })
    focusY!: number | null;

    /** Text over the photo in the video; null = none. Only on photos. */
    @Column({ type: "simple-json", nullable: true })
    caption!: FlashbackCaption | null;
}
