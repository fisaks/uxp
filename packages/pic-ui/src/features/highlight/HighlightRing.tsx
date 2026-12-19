import { Box } from "@mui/material";
import React from "react";

const RING = 3;

/** The background of a ring split in equal slices, one per color (a single color is plain). */
export const ringBackground = (colors: string[]) =>
    colors.length === 1
        ? colors[0]
        : `conic-gradient(${colors.map((c, i) => `${c} ${(i * 100) / colors.length}% ${((i + 1) * 100) / colors.length}%`).join(", ")})`;

/** A border inside its (relatively positioned) parent that does not catch clicks; several colors share it in equal slices. */
export const HighlightRing = ({ colors }: { colors: string[] }) => (
    <Box
        sx={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            padding: `${RING}px`,
            background: ringBackground(colors),
            // Show only the ring: the content box is cut out of the full box.
            WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
            WebkitMaskComposite: "xor",
            mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
        }}
    />
);
