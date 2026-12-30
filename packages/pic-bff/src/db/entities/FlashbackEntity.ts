import { FlashbackBackdrop, FlashbackBorder, FlashbackCaption, FlashbackCard, FlashbackOutputHeight, FlashbackSong, FlashbackStyleId } from "@pic/common";
import { luxonTransformer } from "@uxp/bff-common";
import { DateTime } from "luxon";
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

/** What a preview was made from, which "Undo changes" puts back. The resolution is not in it: a draft has one size, so changing the resolution does not make a preview out of date. */
export type FlashbackSnapshotItem =
    | { photoId: number; fit: boolean; focusX: number | null; focusY: number | null; caption?: FlashbackCaption | null }
    | { card: FlashbackCard };

export type FlashbackPreviewSnapshot = {
    /** The photos only (kept for snapshots read by the code before cards); `items` has everything. */
    photoIds: number[];
    /** Photos and cards in order; left out in snapshots made before cards existed (then `photoIds` and `framing` are the project). */
    items?: FlashbackSnapshotItem[];
    style?: FlashbackStyleId | null;
    /** Left out in snapshots made before frames existed (then there was none). */
    border?: FlashbackBorder | null;
    /** Left out in snapshots made before backdrops existed (then there was none). */
    backdrop?: FlashbackBackdrop | null;
    songs: FlashbackSong[];
    slotSec: number | null;
    seed: number;
    /** How the photos were framed; left out in snapshots made before framing existed. */
    framing?: { photoId: number; fit: boolean; focusX: number | null; focusY: number | null }[];
};

/** A Flashback project (always has a name, the server makes one when it is created): photos in order (FlashbackPhotoEntity) and songs, rendered to a video on request. Per user. */
@Entity("flashbacks")
@Index("IDX_FLASHBACKS_USER", ["createdBy", "active"])
export class FlashbackEntity {
    constructor(init?: Partial<FlashbackEntity>) {
        Object.assign(this, init);
    }

    @PrimaryGeneratedColumn()
    id!: number;

    /** The uuid of the user (Token.uuid). */
    @Column({ type: "varchar", length: 64 })
    createdBy!: string;

    @Column({ type: "varchar", length: 200, nullable: true })
    name!: string | null;

    /** Each user has one active project: the one "Add to Flashback" puts photos in and the page shows. The others wait in the list. */
    @Column({ type: "boolean", default: false })
    active!: boolean;

    /** Seconds per photo; null = automatic (the music decides). */
    @Column({ type: "double", nullable: true })
    slotSec!: number | null;

    /** Seeds the effect and transition choice: the same seed gives the same video. */
    @Column({ type: "int", unsigned: true })
    seed!: number;

    @Column({ type: "simple-json" })
    songs!: FlashbackSong[];

    /** The resolution (height) of the final render, chosen in the render dialog. */
    @Column({ type: "smallint", unsigned: true, default: 1080 })
    outputHeight!: FlashbackOutputHeight;

    /** The look of the cards; null = the default. */
    @Column({ type: "varchar", length: 20, nullable: true })
    style!: FlashbackStyleId | null;

    /** The picture frame over the video; null = none. */
    @Column({ type: "simple-json", nullable: true })
    border!: FlashbackBorder | null;

    /** What fills the area outside the frame, as set; null = none. Only counts with a frame it fits (`flashbackBackdropFor`). */
    @Column({ type: "simple-json", nullable: true })
    backdrop!: FlashbackBackdrop | null;

    /** The clip in VID Home videos made by the last render. */
    @Column({ type: "varchar", length: 64, nullable: true })
    vidClipId!: string | null;

    /** What the last full render was made from, to tell when the video is out of date. */
    @Column({ type: "char", length: 64, nullable: true })
    renderedSettingsHash!: string | null;

    /** The same for the draft preview. */
    @Column({ type: "char", length: 64, nullable: true })
    previewSettingsHash!: string | null;

    /** What the last preview was made from, for "Undo changes". Null for a preview made before this existed, or none. The column is `mediumtext` (made by a migration; `simple-json` has no way to say it). */
    @Column({ type: "simple-json", nullable: true })
    previewSnapshot!: FlashbackPreviewSnapshot | null;

    @CreateDateColumn({ type: "timestamp", transformer: luxonTransformer })
    createdAt!: DateTime;

    @UpdateDateColumn({ type: "timestamp", transformer: luxonTransformer })
    updatedAt!: DateTime;
}
