import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from "typeorm";
import { AlbumEntity } from "./AlbumEntity";
import { PhotoEntity } from "./PhotoEntity";

/** A photo in an album. The rows go when the photo or the album is deleted (foreign keys in the migration). */
@Entity("album_photos")
@Index("IDX_ALBUM_PHOTOS_PHOTO", ["photoId"])
export class AlbumPhotoEntity {
    constructor(init?: Partial<AlbumPhotoEntity>) {
        Object.assign(this, init);
    }

    @PrimaryColumn({ type: "int" })
    albumId!: number;

    @ManyToOne(() => AlbumEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "albumId", foreignKeyConstraintName: "FK_ALBUM_PHOTOS_ALBUM" })
    album?: AlbumEntity;

    @PrimaryColumn({ type: "int" })
    photoId!: number;

    @ManyToOne(() => PhotoEntity, { onDelete: "CASCADE" })
    @JoinColumn({ name: "photoId", foreignKeyConstraintName: "FK_ALBUM_PHOTOS_PHOTO" })
    photo?: PhotoEntity;

    /** When the photo was put in the album, for the order in an album that has no date order of its own. */
    @Column({ type: "datetime", precision: 6, default: () => "CURRENT_TIMESTAMP(6)" })
    addedAt!: Date;
}
