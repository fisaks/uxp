import { FLASHBACK_ASPECT, FLASHBACK_BORDER_MATERIALS, FLASHBACK_BORDER_SHAPES, FlashbackBorder, FlashbackBorderLayout } from "./types/flashback.type";

// The geometry and naming of the picture frame over a Flashback video. The drawing itself is in pic-bff.

/** Design size the frame is laid out in; other sizes scale from it. */
export const FLASHBACK_BORDER_DESIGN = { width: 1920, height: 1080 } as const;
/** Where the two ovals of "oval2" have their centres, from the middle (design units). */
const OVAL2_OFFSET = 440;

export const flashbackBorderLayout = ({ shape, mat }: FlashbackBorder): FlashbackBorderLayout => {
    switch (shape) {
        case "rectangle":
            return mat ? { hw: 740, hh: 380, mat: 50, band: 90, ellipse: false, centres: [0] } : { hw: 790, hh: 430, mat: 0, band: 90, ellipse: false, centres: [0] };
        case "round":
            return mat ? { hw: 400, hh: 400, mat: 40, band: 80, ellipse: true, centres: [0] } : { hw: 440, hh: 440, mat: 0, band: 80, ellipse: true, centres: [0] };
        case "oval":
            return mat ? { hw: 300, hh: 400, mat: 40, band: 80, ellipse: true, centres: [0] } : { hw: 340, hh: 440, mat: 0, band: 80, ellipse: true, centres: [0] };
        case "oval2":
            return mat
                ? { hw: 300, hh: 400, mat: 40, band: 80, ellipse: true, centres: [-OVAL2_OFFSET, OVAL2_OFFSET] }
                : { hw: 340, hh: 440, mat: 0, band: 80, ellipse: true, centres: [-OVAL2_OFFSET, OVAL2_OFFSET] };
    }
};

/** The see-through window of ONE item as fractions of the video (no frame = all of it; with two ovals one oval, as each photo fills one), its width / height, and whether the window is round. */
export const flashbackBorderBox = (border: FlashbackBorder | null): { x: number; y: number; w: number; h: number; aspect: number; round: boolean } => {
    if (!border) return { x: 0, y: 0, w: 1, h: 1, aspect: FLASHBACK_ASPECT, round: false };
    const { hw, hh, ellipse } = flashbackBorderLayout(border);
    const w = (2 * hw) / FLASHBACK_BORDER_DESIGN.width;
    const h = (2 * hh) / FLASHBACK_BORDER_DESIGN.height;
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h, aspect: (w * FLASHBACK_BORDER_DESIGN.width) / (h * FLASHBACK_BORDER_DESIGN.height), round: ellipse };
};

/** The name of a frame in a URL: `none`, or `shape-material-1` / `shape-material-0` (with / without mat). */
export const flashbackBorderKey = (border: FlashbackBorder | null): string => (border ? `${border.shape}-${border.material}-${border.mat ? 1 : 0}` : "none");
export const FLASHBACK_BORDER_KEY_PATTERN = `^(none|(${FLASHBACK_BORDER_SHAPES.join("|")})-(${FLASHBACK_BORDER_MATERIALS.join("|")})-[01])$`;
