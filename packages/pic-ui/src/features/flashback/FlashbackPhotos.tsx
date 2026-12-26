import CloseIcon from "@mui/icons-material/Close";
import RemoveCircleOutlineIcon from "@mui/icons-material/RemoveCircleOutline";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import VerticalAlignTopIcon from "@mui/icons-material/VerticalAlignTop";
import { Box } from "@mui/material";
import { FlashbackFramingRequest, FlashbackPhotoFraming, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect } from "react";
import { BarAction, SelectionActionBar } from "../selection/SelectionActionBar";
import { Selection } from "../selection/useSelection";
import { useUndo } from "../../common/UndoProvider";
import { apiUrl } from "../../api/pic-urls";
import { ListPhotoViewer } from "../viewer/PhotoViewer";
import { useAddFlashbackPhotosMutation, useOrderFlashbackPhotosMutation, useRemoveFlashbackPhotoMutation, useRemoveFlashbackPhotosMutation, useSetFlashbackFramingMutation } from "./flashback.api";
import { useFlashbackViewerTools } from "./useFlashbackViewerTools";
import { SortableItems } from "./SortableItems";

const SIZE = 96;

/** The order after `moved` was dropped at its new place: every selected photo goes with it, as one block in the order they had. */
const withSelected = (before: number[], next: number[], moved: number, selected: ReadonlySet<number>): number[] => {
    if (!selected.has(moved) || selected.size < 2) return next;
    const block = before.filter((id) => selected.has(id));
    const rest = next.filter((id) => !selected.has(id) || id === moved);
    const at = rest.indexOf(moved);
    return [...rest.slice(0, at), ...block, ...rest.slice(at + 1)];
};

/** The photos of the project in video order: drag one to move it, the cross takes it out, a click opens it in the viewer (zoom, the original). */
export const FlashbackPhotos = ({
    photos,
    framing,
    viewing,
    onView,
    selection,
    title,
}: {
    /** The name of the Flashback, shown in the viewer. */
    title?: string;
    /** Which photos are selected (the page owns it: the header has the button that starts selecting). */
    selection: Selection;
    photos: TimelinePhoto[];
    framing: FlashbackPhotoFraming[];
    /** The index of the photo open in the viewer, if any (the page leaves its own keys alone then). */
    viewing: number | null;
    onView: (index: number | null) => void;
}) => {
    const [order] = useOrderFlashbackPhotosMutation();
    const [remove] = useRemoveFlashbackPhotoMutation();
    const [removeMany] = useRemoveFlashbackPhotosMutation();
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
    // A photo that is gone (taken out, Undo of a render) cannot stay selected.
    useEffect(() => {
        const gone = [...selection.ids].filter((id) => !photos.some((p) => p.id === id));
        if (gone.length) selection.setMany(gone, false);
    }, [photos, selection]);
    useEffect(() => {
        if (!selection.active || viewing !== null) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && selection.clear();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [selection, viewing]);
    /** Puts the selected photos first or last, in the order they have; Undo puts the old order back. */
    const moveSelected = async (where: "start" | "end") => {
        const before = photos.map((p) => p.id);
        const picked = before.filter((id) => selection.ids.has(id));
        const others = before.filter((id) => !selection.ids.has(id));
        await order(where === "start" ? [...picked, ...others] : [...others, ...picked]).unwrap();
        showUndo(`${picked.length} photos moved`, async () => void (await order(before).unwrap()));
    };
    const takeOutSelected = async () => {
        const before = photos.map((p) => p.id);
        const picked = before.filter((id) => selection.ids.has(id));
        const framed = picked.flatMap((id) => framingOf(id) ?? []);
        await removeMany(picked).unwrap();
        showUndo(`${picked.length} photos taken out`, async () => {
            await add({ photoIds: picked }).unwrap();
            await order(before).unwrap();
            for (const f of framed) await setFraming({ photoId: f.photoId, fit: f.fit, focusX: f.focusX, focusY: f.focusY }).unwrap();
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
                onChange={(next, movedKey) => {
                    const before = photos.map((p) => p.id);
                    const ids = withSelected(before, next.map((p) => p.id), Number(movedKey), selection.ids);
                    void order(ids)
                        .unwrap()
                        .then(() => showUndo(ids.length && selection.ids.size > 1 && selection.ids.has(Number(movedKey)) ? "Photos moved" : "Photo moved", async () => void (await order(before).unwrap())));
                }}
                layout="grid"
                carryAlong={(key) =>
                    selection.ids.size > 1 && selection.ids.has(Number(key)) ? photos.filter((p) => selection.ids.has(p.id)).map((p) => String(p.id)) : []
                }
                onItemKey={(e, p, i) => {
                    if (e.key === "Enter") (selection.active ? selection.toggle(p.id) : onView(i));
                    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
                        e.preventDefault(); // the browser would bookmark the page
                        void takeOut(p.id);
                    }
                }}
                sx={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, ${SIZE}px)`, gap: 0.5 }}
                renderItem={(p, i) => (
                    <Box
                        onClick={(e) => {
                            if (selection.active) (e.shiftKey ? selection.selectRange : selection.toggle)(p.id);
                            else onView(i);
                        }}
                        sx={{
                            position: "relative",
                            width: SIZE,
                            height: SIZE,
                            "&:hover .remove, &:hover .check": { opacity: 1 },
                            "@media (hover: none)": { "& .remove": { opacity: selection.active ? 0 : 1 }, "& .check": { opacity: 1 } },
                        }}
                    >
                        <img
                            src={apiUrl(`photos/${p.id}/image/thumb?v=${p.sha256}`)}
                            alt=""
                            loading="lazy"
                            draggable={false}
                            style={{ width: SIZE, height: SIZE, objectFit: "cover", display: "block", transform: selection.ids.has(p.id) ? "scale(0.88)" : "none", transition: "transform 0.1s" }}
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
                        <Box
                            className="check"
                            onClick={(e) => {
                                e.stopPropagation();
                                if (e.shiftKey) selection.selectRange(p.id);
                                else selection.toggle(p.id);
                            }}
                            sx={{
                                position: "absolute",
                                top: 4,
                                left: 4,
                                width: 22,
                                height: 22,
                                borderRadius: "50%",
                                border: "2px solid white",
                                bgcolor: selection.ids.has(p.id) ? "primary.main" : "rgba(0,0,0,0.35)",
                                color: "primary.contrastText",
                                fontSize: 14,
                                lineHeight: "18px",
                                textAlign: "center",
                                boxShadow: 1,
                                transition: "opacity 0.1s",
                                opacity: selection.active ? 1 : 0,
                            }}
                        >
                            {selection.ids.has(p.id) ? "✓" : ""}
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
            {selection.active && (
                <SelectionActionBar
                    photoIds={photos.map((p) => p.id).filter((id) => selection.ids.has(id))}
                    onDone={selection.clear}
                    allSelected={selection.ids.size === photos.length}
                    onToggleAll={() => selection.setMany(photos.map((p) => p.id), selection.ids.size !== photos.length)}
                    extras={{
                        hide: ["tag", "album", "favorite", "delete", "rotate", "flashback"],
                        visible: (
                            <>
                                <BarAction label="To start" icon={<VerticalAlignTopIcon />} disabled={!selection.ids.size} onClick={() => void moveSelected("start")} />
                                <BarAction label="To end" icon={<VerticalAlignBottomIcon />} disabled={!selection.ids.size} onClick={() => void moveSelected("end")} />
                                <BarAction label="Take out" icon={<RemoveCircleOutlineIcon />} color="error" disabled={!selection.ids.size} onClick={() => void takeOutSelected()} />
                            </>
                        ),
                    }}
                />
            )}
            {viewing !== null && <ListPhotoViewer photos={photos} index={viewing} onChange={onView} onClose={closeViewer} tools={tools} title={title} />}
        </>
    );
};
