import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { PhotoEntity } from "./PhotoEntity";
import { TagEntity } from "./TagEntity";

/** A tag on a photo. The rows go when the photo or the tag is deleted (foreign keys in the migration). */
@Entity("photo_tags")
@Index("IDX_PHOTO_TAGS_TAG", ["tagId", "photoId"])
export class PhotoTagEntity {
    constructor(init?: Partial<PhotoTagEntity>) {
        Object.assign(this, init);
    }

    @PrimaryColumn({ type: "int" })
    photoId!: number;

    @ManyToOne(() => PhotoEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "photoId", foreignKeyConstraintName: "FK_PHOTO_TAGS_PHOTO" })
    photo?: PhotoEntity;

    @PrimaryColumn({ type: "int" })
    tagId!: number;

    @ManyToOne(() => TagEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "tagId", foreignKeyConstraintName: "FK_PHOTO_TAGS_TAG" })
    tag?: TagEntity;
}
