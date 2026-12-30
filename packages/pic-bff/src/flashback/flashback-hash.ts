import { FlashbackBackdrop, FlashbackBorder, flashbackBackdropFor, FlashbackCaption, FlashbackCard, FlashbackOutputHeight, FlashbackRenderMode, FlashbackSong, FlashbackStyleId } from "@pic/common";
import { createHash } from "crypto";

export type HashInput = {
    mode: FlashbackRenderMode;
    /** Photos (id and image version: file hash plus the look) and cards in video order. */
    items: (
        | { id: number; version: string; framing?: { fit: boolean; focusX: number | null; focusY: number | null }; caption?: FlashbackCaption }
        | { card: FlashbackCard }
    )[];
    /** The look of the cards and captions; null or left out = the default. Only counts when there are cards or captions. */
    style?: FlashbackStyleId | null;
    /** The picture frame; null or left out = none. */
    border?: FlashbackBorder | null;
    /** What fills the area outside the frame, as set; only the part that counts (`flashbackBackdropFor`) goes in the hash. */
    backdrop?: FlashbackBackdrop | null;
    songs: Pick<FlashbackSong, "source" | "id" | "durationSec" | "gainDb">[];
    slotSec: number | null;
    seed: number;
    outputHeight: FlashbackOutputHeight;
};

/** What a video was made from: when it differs from the project now, the video is out of date. A draft has one size, so the resolution is not part of its hash. */
export const settingsHash = (input: HashInput): string => {
    const backdrop = flashbackBackdropFor(input.border ?? null, input.backdrop);
    const parts = {
        // Framing only when it is not the usual one, a caption only when there is one, and cards only when there are some, so videos made before they existed stay up to date.
        photos: input.items.map((p) =>
            "card" in p
                ? ["card", p.card.title, p.card.subline ?? null]
                : [
                      p.id,
                      p.version,
                      ...(p.framing ? [p.framing.fit, p.framing.focusX, p.framing.focusY] : []),
                      ...(p.caption ? [{ caption: p.caption.text, at: p.caption.position }] : []),
                  ]
        ),
        songs: input.songs.map((s) => [s.source, s.id, s.durationSec, s.gainDb ?? 0]),
        slotSec: input.slotSec,
        seed: input.seed,
        height: input.mode === "draft" ? 0 : input.outputHeight,
        // Last and only when set, so videos made before cards and captions existed stay up to date.
        ...(input.style && input.items.some((p) => "card" in p || p.caption) ? { style: input.style } : {}),
        // After the style, and only when there is a frame, so videos made before frames existed stay up to date.
        ...(input.border ? { border: [input.border.shape, input.border.material, input.border.mat] } : {}),
        // After the frame, and only when it counts, so videos made before backdrops existed stay up to date.
        ...(backdrop ? { backdrop: [backdrop.id, backdrop.front] } : {}),
    };
    return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
};
