import CloseIcon from "@mui/icons-material/Close";
import { Box } from "@mui/material";
import { FlashbackFramingRequest, FlashbackPhotoFraming, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback } from "react";
import { useUndo } from "../../common/UndoProvider";
import { apiUrl } from "../../api/pic-urls";
import { ListPhotoViewer } from "../viewer/PhotoViewer";
import { useAddFlashbackPhotosMutation, useOrderFlashbackPhotosMutation, useRemoveFlashbackPhotoMutation, useSetFlashbackFramingMutation } from "./flashback.api";
import { useFlashbackViewerTools } from "./useFlashbackViewerTools";
import { SortableItems } from "./SortableItems";

const SIZE = 96;

/** The photos of the project in video order: drag one to move it, the cross takes it out, a click opens it in the viewer (zoom, the original). */
export const FlashbackPhotos = ({
    photos,
    framing,
    viewing,
    onView,
}: {
    photos: TimelinePhoto[];
    framing: FlashbackPhotoFraming[];
    /** The index of the photo open in the viewer, if any (the page leaves its own keys alone then). */
    viewing: number | null;
    onView: (index: number | null) => void;
}) => {
    const [order] = useOrderFlashbackPhotosMutation();
    const [remove] = useRemoveFlashbackPhotoMutation();
    const [add] = useAddFlashbackPhotosMutation();
    const [setFraming] = useSetFlashbackFramingMutation();
    const framingOf = (photoId: number) => framing.find((f) => f.photoId === photoId);
    /** Saves the framing of a photo; Undo puts the one it had back. */
    const saveFraming = async (photoId: number, request: FlashbackFramingRequest) => {
        const before = framingOf(photoId);
        await setFraming({ photoId, ...request }).unwrap();
        showUndo("Framing changed", async () => {
            await setFraming({ photoId, fit: before?.fit ?? false, focusX: before?.focusX ?? null, focusY: before?.focusY ?? null }).unwrap();
        });
    };
    const showUndo = useUndo();
    const portalContainer = usePortalContainerRef();
    /** Takes the photo out; Undo puts it back in the place it had. */
    const takeOut = async (photoId: number) => {
        const before = photos.map((p) => p.id);
        const framed = framingOf(photoId); // the row goes with the photo, so Undo has to set it again
        await remove(photoId).unwrap();
        showUndo("Photo taken out", async () => {
            await add({ photoIds: [photoId] }).unwrap();
            await order(before).unwrap();
            if (framed) await setFraming({ photoId, fit: framed.fit, focusX: framed.focusX, focusY: framed.focusY }).unwrap();
        });
    };
    const closeViewer = useCallback(() => onView(null), [onView]);
    const tools = useFlashbackViewerTools({
        photo: viewing === null ? undefined : photos[viewing],
        framing,
        takeOut: (photoId) => void takeOut(photoId),
        saveFraming: (photoId, request) => void saveFraming(photoId, request),
    });
    return (
        <>
            <SortableItems
                items={photos}
                getKey={(p) => String(p.id)}
                onChange={(next) => {
                    const before = photos.map((p) => p.id);
                    void order(next.map((p) => p.id))
                        .unwrap()
                        .then(() => showUndo("Photo moved", async () => void (await order(before).unwrap())));
                }}
                layout="grid"
                onItemKey={(e, p, i) => {
                    if (e.key === "Enter") onView(i);
                    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
                        e.preventDefault(); // the browser would bookmark the page
                        void takeOut(p.id);
                    }
                }}
                sx={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, ${SIZE}px)`, gap: 0.5 }}
                renderItem={(p, i) => (
                    <Box
                        onClick={() => onView(i)}
                        sx={{
                            position: "relative",
                            width: SIZE,
                            height: SIZE,
                            "&:hover .remove": { opacity: 1 },
                            "@media (hover: none)": { "& .remove": { opacity: 1 } },
                        }}
                    >
                        <img
                            src={apiUrl(`photos/${p.id}/image/thumb?v=${p.sha256}`)}
                            alt=""
                            loading="lazy"
                            draggable={false}
                            style={{ width: SIZE, height: SIZE, objectFit: "cover", display: "block" }}
                        />
                        <Box
                            sx={{
                                position: "absolute",
                                left: 2,
                                bottom: 2,
                                px: 0.5,
                                borderRadius: 0.5,
                                fontSize: 11,
                                color: "common.white",
                                bgcolor: "rgba(0,0,0,0.55)",
                            }}
                        >
                            {i + 1}
                        </Box>
                        <TooltipIconButton
                            className="remove"
                            size="small"
                            tooltip="Take out of the Flashback (Ctrl+D)"
                            tooltipPortal={portalContainer}
                            onClick={(e) => {
                                e.stopPropagation();
                                void takeOut(p.id);
                            }}
                            sx={{
                                position: "absolute",
                                top: 2,
                                right: 2,
                                p: 0.25,
                                opacity: 0,
                                color: "common.white",
                                bgcolor: "rgba(0,0,0,0.6)",
                                "&:hover": { bgcolor: "rgba(0,0,0,0.8)" },
                            }}
                        >
                            <CloseIcon fontSize="small" />
                        </TooltipIconButton>
                    </Box>
                )}
            />
            {viewing !== null && <ListPhotoViewer photos={photos} index={viewing} onChange={onView} onClose={closeViewer} tools={tools} />}
        </>
    );
};
