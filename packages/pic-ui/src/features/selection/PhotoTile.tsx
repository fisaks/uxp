import { Box } from "@mui/material";
import { keyframes } from "@mui/material/styles";
import React, { useRef } from "react";
import { apiUrl } from "../../api/pic-urls";
import { HighlightRing } from "../highlight/HighlightRing";
import { Selection } from "./useSelection";

const pulse = keyframes`
    0%, 100% { opacity: 0; }
    50% { opacity: 1; }
`;

const LONG_PRESS_MS = 450;
const MOVE_LIMIT = 10;

/**
 * One thumbnail. Click opens (or toggles while selecting). A long press on touch (while selecting: everything up to it), the check circle
 * (shown on hover, always while selecting) or Ctrl-click starts selecting, Shift-click selects a range, wherever you are in the grid.
 */
export const PhotoTile = ({
    photo,
    size,
    selection,
    onOpen,
    highlight,
    flash,
}: {
    photo?: { id: number; sha256: string };
    size: number;
    selection: Selection;
    onOpen: () => void;
    /** Colors of the highlighted tags and albums the photo is in: drawn as a border. */
    highlight?: string[];
    /** Pulses an outline for a moment: "this is the photo you asked for". */
    flash?: boolean;
}) => {
    const press = useRef<{ timer: number; x: number; y: number } | null>(null);
    const longPressed = useRef(false);
    const selected = !!photo && selection.ids.has(photo.id);

    const cancelPress = () => {
        if (press.current) window.clearTimeout(press.current.timer);
        press.current = null;
    };

    return (
        <Box
            sx={{
                position: "relative",
                width: size,
                height: size,
                bgcolor: "action.hover",
                flexShrink: 0,
                cursor: photo ? "pointer" : "default",
                userSelect: "none",
                WebkitTouchCallout: "none",
                "& .pic-check": { opacity: selection.active ? 1 : 0 },
                "@media (hover: hover)": { "&:hover .pic-check": { opacity: 1 } },
            }}
            onPointerDown={(e) => {
                if (!photo || e.pointerType === "mouse") return;
                longPressed.current = false;
                press.current = {
                    x: e.clientX,
                    y: e.clientY,
                    timer: window.setTimeout(() => {
                        longPressed.current = true;
                        selection.selectRange(photo.id); // no earlier photo: just this one
                        navigator.vibrate?.(20);
                    }, LONG_PRESS_MS),
                };
            }}
            onPointerMove={(e) => {
                if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > MOVE_LIMIT) cancelPress();
            }}
            onPointerUp={cancelPress}
            onPointerCancel={cancelPress}
            onPointerLeave={cancelPress}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
                if (!photo) return;
                if (longPressed.current) {
                    longPressed.current = false;
                    return;
                }
                if (e.shiftKey) selection.selectRange(photo.id);
                else if (selection.active || e.ctrlKey || e.metaKey) selection.toggle(photo.id);
                else onOpen();
            }}
        >
            {photo && (
                <img
                    src={apiUrl(`photos/${photo.id}/image/thumb?v=${photo.sha256}`)}
                    alt=""
                    loading="lazy"
                    draggable={false}
                    style={{
                        width: size,
                        height: size,
                        objectFit: "cover",
                        display: "block",
                        transform: selected ? "scale(0.88)" : "none",
                        transition: "transform 0.1s",
                    }}
                />
            )}
            {!!highlight?.length && <HighlightRing colors={highlight} />}
            {flash && (
                <Box
                    sx={{
                        position: "absolute",
                        inset: 0,
                        pointerEvents: "none",
                        boxShadow: "inset 0 0 0 4px #fff, inset 0 0 0 7px #000",
                        animation: `${pulse} 0.9s ease-in-out 3`,
                        opacity: 0,
                    }}
                />
            )}
            {photo && (
                <Box
                    className="pic-check"
                    onClick={(e) => {
                        e.stopPropagation();
                        if (e.shiftKey) selection.selectRange(photo.id);
                        else selection.toggle(photo.id);
                    }}
                    sx={{
                        position: "absolute",
                        top: 4,
                        left: 4,
                        width: 22,
                        height: 22,
                        borderRadius: "50%",
                        border: "2px solid white",
                        bgcolor: selected ? "primary.main" : "rgba(0,0,0,0.35)",
                        color: "primary.contrastText",
                        fontSize: 14,
                        lineHeight: "18px",
                        textAlign: "center",
                        boxShadow: 1,
                        transition: "opacity 0.1s",
                    }}
                >
                    {selected ? "✓" : ""}
                </Box>
            )}
        </Box>
    );
};
