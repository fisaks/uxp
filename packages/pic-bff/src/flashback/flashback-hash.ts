import { FlashbackOutputHeight, FlashbackRenderMode, FlashbackSong } from "@pic/common";
import { createHash } from "crypto";

export type HashInput = {
    mode: FlashbackRenderMode;
    /** Photo id and image version (file hash plus the look) in video order. */
    photos: { id: number; version: string; framing?: { fit: boolean; focusX: number | null; focusY: number | null } }[];
    songs: Pick<FlashbackSong, "source" | "id" | "durationSec" | "gainDb">[];
    slotSec: number | null;
    seed: number;
    outputHeight: FlashbackOutputHeight;
};

/** What a video was made from: when it differs from the project now, the video is out of date. A draft has one size, so the resolution is not part of its hash. */
export const settingsHash = (input: HashInput): string => {
    const parts = {
        // Framing only when it is not the usual one, so videos made before it existed stay up to date.
        photos: input.photos.map((p) => (p.framing ? [p.id, p.version, p.framing.fit, p.framing.focusX, p.framing.focusY] : [p.id, p.version])),
        songs: input.songs.map((s) => [s.source, s.id, s.durationSec, s.gainDb ?? 0]),
        slotSec: input.slotSec,
        seed: input.seed,
        height: input.mode === "draft" ? 0 : input.outputHeight,
    };
    return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
};
