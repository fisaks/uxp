import { AdjustSettings, PhotoDateSource, RedEyeSpot } from "@pic/common";
import { luxonTransformer } from "@uxp/bff-common";
import { naiveDateTimeTransformer } from "../naive-datetime.transformer";
import { DateTime } from "luxon";
import { Column, CreateDateColumn, DeleteDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity("photos")
@Index("IDX_PHOTOS_TAKEN_AT", ["takenAt", "id"])
@Index("IDX_PHOTOS_SHA256", ["sha256"])
@Index("IDX_PHOTOS_DELETED_AT", ["deletedAt"])
export class PhotoEntity {
    constructor(init?: Partial<PhotoEntity>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    /** Path below the library root, the identity of the file. Binary collation: file names are case sensitive (`a.jpg` and `a.JPG` can both exist). */
    @Column({ type: "varchar", length: 700, unique: true, collation: "utf8mb4_bin" })
    relPath!: string;

    /** Bytes; with fileMtimeMs it tells the scanner whether a file changed since the last scan. */
    @Column({ type: "int", unsigned: true })
    size!: number;

    @Column({ type: "double" })
    fileMtimeMs!: number;

    @Column({ type: "char", length: 64 })
    sha256!: string;

    @Column({ type: "varchar", length: 50 })
    mimeType!: string;

    /** Pixels as displayed, that is after EXIF orientation is applied. */
    @Column({ type: "int", unsigned: true, nullable: true })
    width!: number | null;

    @Column({ type: "int", unsigned: true, nullable: true })
    height!: number | null;

    /**
     * When the photo was taken, as a DateTime in PIC_TIMEZONE (Helsinki). EXIF has no time zone, so the database holds the camera's clock
     * reading as it is and the transformer puts the zone back (naive-datetime.transformer.ts).
     */
    @Column({ type: "datetime", transformer: naiveDateTimeTransformer })
    takenAt!: DateTime;

    /** Where takenAt came from: exif, filename, mtime (last resort, a guess) or manual (set in the app; a scan keeps it). */
    @Column({ type: "enum", enum: ["exif", "filename", "mtime", "manual"] })
    takenAtSource!: PhotoDateSource;

    @Column({ type: "varchar", length: 100, nullable: true })
    cameraModel!: string | null;

    /** Degrees clockwise (0, 90, 180, 270) the user turned the photo, on top of its EXIF orientation. The file is never changed. A rescan must not touch it. */
    @Column({ type: "smallint", unsigned: true, default: 0 })
    rotation!: number;

    /** The red-eye fixes the user made, in the EXIF-oriented photo (before `rotation`). Null = none. The file is never changed. A rescan must not touch it. */
    @Column({ type: "simple-json", nullable: true })
    redEye!: RedEyeSpot[] | null;

    /** The brightness, contrast, warmth and sharpness the user set, only the ones that are not 0. Null = none. Applied before `rotation`. The file is never changed. A rescan must not touch it. */
    @Column({ type: "simple-json", nullable: true })
    adjust!: AdjustSettings | null;

    /** Written in the app. A rescan must not touch it. */
    @Column({ type: "text", nullable: true })
    caption!: string | null;

    /**
     * When the photo was moved to the Trash; null = in the library. A soft delete: TypeORM leaves such rows out of every find and query
     * unless `withDeleted` is given, so only the scanner and the Trash read them. Tag and album links stay, Restore brings everything back.
     */
    @DeleteDateColumn({ type: "timestamp", nullable: true, transformer: luxonTransformer })
    deletedAt!: DateTime | null;

    @CreateDateColumn({ type: "timestamp", transformer: luxonTransformer })
    createdAt!: DateTime;

    @UpdateDateColumn({ type: "timestamp", update: false, transformer: luxonTransformer })
    updatedAt!: DateTime;
}
