import { Box } from "@mui/material";
import { FlashbackFramingRequest, TimelinePhoto } from "@pic/common";
import React, { useRef } from "react";
import { cutOf, isMovable } from "./framing";

/**
 * The 16:9 outline over the shown photo (the viewer puts this in the box of the image). Not editing: a thin outline, to see what the video keeps,
 * and nothing for a photo shown whole. Editing: the rest is dimmed and the outline follows the pointer; a press inside it grabs it where it is,
 * a press elsewhere puts its centre there.
 */
export const FramingOverlay = ({
    photo,
    framing,
    editing,
    aspect,
    round,
    onChange,
}: {
    photo: TimelinePhoto;
    framing: FlashbackFramingRequest;
    editing: boolean;
    /** The shape of the video's window: width / height, and whether it is round or oval (the outline is then an ellipse). */
    aspect: number;
    round: boolean;
    onChange: (focusX: number, focusY: number) => void;
}) => {
    const boxRef = useRef<HTMLDivElement>(null);
    const grab = useRef<{ dx: number; dy: number } | null>(null);
    if (framing.fit || !isMovable(photo, aspect)) return null;
    const cut = cutOf(photo, framing.focusX, framing.focusY, aspect);

    const at = (e: React.PointerEvent) => {
        const r = boxRef.current!.getBoundingClientRect();
        return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    };
    const move = (e: React.PointerEvent) => {
        if (!grab.current) return;
        const p = at(e);
        const next = cutOf(photo, p.x - grab.current.dx, p.y - grab.current.dy, aspect);
        onChange(next.x, next.y);
    };
    const down = (e: React.PointerEvent) => {
        e.stopPropagation(); // the stage must not swipe or zoom
        const p = at(e);
        const inside = Math.abs(p.x - cut.x) <= cut.w / 2 && Math.abs(p.y - cut.y) <= cut.h / 2;
        grab.current = inside ? { dx: p.x - cut.x, dy: p.y - cut.y } : { dx: 0, dy: 0 };
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
    };
    const up = (e: React.PointerEvent) => {
        e.stopPropagation();
        grab.current = null;
    };
    return (
        <Box
            ref={boxRef}
            onPointerDown={editing ? down : undefined}
            onPointerMove={editing ? move : undefined}
            onPointerUp={editing ? up : undefined}
            onPointerCancel={editing ? up : undefined}
            onWheel={editing ? (e) => e.stopPropagation() : undefined}
            sx={{ position: "absolute", inset: 0, pointerEvents: editing ? "auto" : "none", touchAction: "none", cursor: editing ? "grab" : "default" }}
        >
            <Box
                sx={{
                    position: "absolute",
                    left: `${(cut.x - cut.w / 2) * 100}%`,
                    top: `${(cut.y - cut.h / 2) * 100}%`,
                    width: `${cut.w * 100}%`,
                    height: `${cut.h * 100}%`,
                    borderRadius: round ? "50%" : undefined,
                    border: editing ? "2px solid #fff" : "1px solid rgba(255,255,255,0.55)",
                    outline: editing ? undefined : "1px solid rgba(0,0,0,0.4)",
                    boxShadow: editing ? "0 0 0 9999px rgba(0,0,0,0.6)" : undefined,
                    pointerEvents: "none",
                }}
            />
        </Box>
    );
};
