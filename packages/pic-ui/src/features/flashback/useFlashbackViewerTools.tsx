import CropIcon from "@mui/icons-material/Crop";
import PlaylistRemoveIcon from "@mui/icons-material/PlaylistRemove";
import { Box, Button, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { FlashbackFramingRequest, FlashbackPhotoFraming, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useState } from "react";
import { ViewerTools } from "../viewer/PhotoViewer";
import { NO_FRAMING, canFrame, cutOf, isMovable } from "./framing";
import { FramingOverlay } from "./FramingOverlay";

const BAR_INSET = 72;
const NUDGE = 0.01;

const same = (a: FlashbackFramingRequest, b: FlashbackFramingRequest) => a.fit === b.fit && a.focusX === b.focusX && a.focusY === b.focusY;

/**
 * What the viewer gets when it is opened from a Flashback: take the photo out (X), and framing (C): a faint 16:9 outline while stepping, and a mode
 * where the outline is dragged (or moved with the arrow keys) and Crop / Fit chosen, left with Done or Cancel.
 */
export const useFlashbackViewerTools = ({
    photo,
    framing,
    takeOut,
    saveFraming,
}: {
    photo: TimelinePhoto | undefined;
    framing: FlashbackPhotoFraming[];
    takeOut: (photoId: number) => void;
    saveFraming: (photoId: number, request: FlashbackFramingRequest) => void;
}): ViewerTools => {
    const portalContainer = usePortalContainerRef();
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState<FlashbackFramingRequest>(NO_FRAMING);
    // Another photo, or none: the mode ends without saving.
    useEffect(() => setEditing(false), [photo?.id]);

    const saved: FlashbackFramingRequest = (() => {
        const f = photo && framing.find((x) => x.photoId === photo.id);
        return f ? { fit: f.fit, focusX: f.focusX, focusY: f.focusY } : NO_FRAMING;
    })();
    const framable = !!photo && canFrame(photo);
    const start = () => {
        setDraft(saved);
        setEditing(true);
    };
    const done = () => {
        if (photo && !same(draft, saved)) saveFraming(photo.id, draft);
        setEditing(false);
    };
    const shown = editing ? draft : saved;
    const label = shown.fit ? "Whole photo" : shown.focusX !== null || shown.focusY !== null ? "Custom crop" : null;

    const nudge = (dx: number, dy: number) => {
        if (!photo) return;
        const cut = cutOf(photo, draft.focusX, draft.focusY);
        const next = cutOf(photo, cut.x + dx, cut.y + dy);
        setDraft({ fit: false, focusX: next.x, focusY: next.y });
    };

    return {
        locked: editing,
        status: label ?? undefined,
        trashNote: "This moves the photo to the Trash, it is not the same as taking it out of the Flashback (X). In the Trash it stays out of the video; restoring it puts it back in the Flashback.",
        bottomInset: editing ? BAR_INSET : 0,
        help: [
            "Flashback: x takes the photo out of the Flashback (Undo shows), c frames it: drag the outline to choose what the 16:9 video keeps, or Fit whole photo",
        ],
        buttons: photo && (
            <>
                {label && (
                    <Typography variant="caption" sx={{ color: "common.white", mr: 0.5, display: { xs: "none", sm: "block" } }}>
                        {label}
                    </Typography>
                )}
                {framable && (
                    <TooltipIconButton
                        tooltip={editing ? "Done framing (C)" : "Framing in the video (C)"}
                        tooltipPortal={portalContainer}
                        sx={{ color: "common.white" }}
                        onClick={() => (editing ? done() : start())}
                    >
                        <CropIcon color={editing || label ? "primary" : "inherit"} />
                    </TooltipIconButton>
                )}
                <TooltipIconButton
                    tooltip="Take out of the Flashback (X)"
                    tooltipPortal={portalContainer}
                    sx={{ color: "common.white" }}
                    onClick={() => takeOut(photo.id)}
                >
                    <PlaylistRemoveIcon />
                </TooltipIconButton>
            </>
        ),
        overlay: photo && framable && (
            <FramingOverlay
                photo={photo}
                framing={shown}
                editing={editing}
                onChange={(focusX, focusY) => setDraft((d) => ({ ...d, fit: false, focusX, focusY }))}
            />
        ),
        bar: photo && editing && (
            <Box
                sx={{
                    position: "absolute",
                    bottom: 12,
                    left: 0,
                    right: 0,
                    mx: "auto",
                    width: "fit-content",
                    maxWidth: "94%",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    px: 2,
                    py: 1,
                    borderRadius: 2,
                    bgcolor: "rgba(0,0,0,0.75)",
                    color: "common.white",
                }}
            >
                <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={draft.fit ? "fit" : "crop"}
                    onChange={(_, v) => v && setDraft((d) => ({ ...d, fit: v === "fit" }))}
                >
                    <ToggleButton value="crop" sx={{ color: "common.white" }}>
                        Crop
                    </ToggleButton>
                    <ToggleButton value="fit" sx={{ color: "common.white" }}>
                        Fit whole photo
                    </ToggleButton>
                </ToggleButtonGroup>
                <Typography variant="body2">
                    {draft.fit
                        ? "The whole photo on a blurred background."
                        : isMovable(photo)
                          ? "Drag the outline to choose what is kept."
                          : "Already 16:9, nothing is cut."}
                </Typography>
                <Button size="small" disabled={same(draft, NO_FRAMING)} onClick={() => setDraft(NO_FRAMING)}>
                    Reset
                </Button>
                <Button size="small" onClick={() => setEditing(false)}>
                    Cancel
                </Button>
                <Button size="small" variant="contained" onClick={done}>
                    Done (C)
                </Button>
            </Box>
        ),
        onEscape: () => {
            if (!editing) return false;
            setEditing(false);
            return true;
        },
        onKeyDown: (e) => {
            if (!photo || e.ctrlKey || e.metaKey || e.altKey) return false;
            const key = e.key.toLowerCase();
            if (editing) {
                const step = e.shiftKey ? NUDGE * 5 : NUDGE;
                if (key === "arrowleft") nudge(-step, 0);
                else if (key === "arrowright") nudge(step, 0);
                else if (key === "arrowup") nudge(0, -step);
                else if (key === "arrowdown") nudge(0, step);
                else if (key === "enter" || key === "c") done();
                else return ["+", "=", "-", "0", "1"].includes(key); // no zoom while framing
                return true;
            }
            if (key === "c" && framable) start();
            else if (key === "x") takeOut(photo.id);
            else return false;
            return true;
        },
    };
};
