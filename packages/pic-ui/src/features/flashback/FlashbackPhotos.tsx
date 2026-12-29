import CloseIcon from "@mui/icons-material/Close";
import RemoveCircleOutlineIcon from "@mui/icons-material/RemoveCircleOutline";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import VerticalAlignTopIcon from "@mui/icons-material/VerticalAlignTop";
import TitleIcon from "@mui/icons-material/Title";
import { Box } from "@mui/material";
import { FlashbackDetail, FlashbackFramingRequest, FlashbackItem, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect } from "react";
import { BarAction, SelectionActionBar } from "../selection/SelectionActionBar";
import { Selection } from "../selection/useSelection";
import { useUndo } from "../../common/UndoProvider";
import { apiUrl } from "../../api/pic-urls";
import { ListPhotoViewer } from "../viewer/PhotoViewer";
import { useSetFlashbackFramingMutation } from "./flashback.api";
import { useFlashbackItemActions } from "./useFlashbackItemActions";
import { useFlashbackViewerTools } from "./useFlashbackViewerTools";
import { SortableItems } from "./SortableItems";

const SIZE = 96;

/** The picture of a tile: the thumbnail of the photo, or the card as it is drawn. */
const tileImage = (item: FlashbackItem, photoById: Map<number, TimelinePhoto>): string =>
    item.kind === "card" ? apiUrl(`flashback/cards/${item.id}/image/thumb?v=${item.version}`) : apiUrl(`photos/${item.photoId}/image/thumb?v=${photoById.get(item.photoId)?.sha256 ?? ""}`);

/** The order after `moved` was dropped at its new place: every selected photo goes with it, as one block in the order they had. */
const withSelected = (before: number[], next: number[], moved: number, selected: ReadonlySet<number>): number[] => {
    if (!selected.has(moved) || selected.size < 2) return next;
    const block = before.filter((id) => selected.has(id));
    const rest = next.filter((id) => !selected.has(id) || id === moved);
    const at = rest.indexOf(moved);
    return [...rest.slice(0, at), ...block, ...rest.slice(at + 1)];
};

/** The photos and cards of the project in video order: drag one to move it, the cross takes it out, a click opens a photo in the viewer (zoom, the original). */
export const FlashbackPhotos = ({
    detail,
    actions,
    viewing,
    onView,
    selection,
    title,
}: {
    /** The name of the Flashback, shown in the viewer. */
    title?: string;
    /** Which items are selected (the page owns it: the header has the button that starts selecting). */
    selection: Selection;
    detail: FlashbackDetail;
    actions: ReturnType<typeof useFlashbackItemActions>;
    /** The index (among the photos) of the photo open in the viewer, if any (the page leaves its own keys alone then). */
    viewing: number | null;
    onView: (index: number | null) => void;
}) => {
    const { photos, items, framing } = detail;
    const [setFraming] = useSetFlashbackFramingMutation();
    const photoById = new Map(photos.map((p) => [p.id, p]));
    const photoIndexOf = (photoId: number) => photos.findIndex((p) => p.id === photoId);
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
    /** Takes the photo or card out; Undo puts it back in the place it had. */
    const takeOut = (item: FlashbackItem) => actions.takeOut([item.id], item.kind === "card" ? "Card removed" : "Photo taken out");
    // An item that is gone (taken out, Undo of a render) cannot stay selected.
    useEffect(() => {
        const gone = [...selection.ids].filter((id) => !items.some((i) => i.id === id));
        if (gone.length) selection.setMany(gone, false);
    }, [items, selection]);
    useEffect(() => {
        if (!selection.active || viewing !== null) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && selection.clear();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [selection, viewing]);
    /** Puts the selected items first or last, in the order they have; Undo puts the old order back. */
    const moveSelected = async (where: "start" | "end") => {
        const before = items.map((i) => i.id);
        const picked = before.filter((id) => selection.ids.has(id));
        const others = before.filter((id) => !selection.ids.has(id));
        await actions.move(where === "start" ? [...picked, ...others] : [...others, ...picked], `${picked.length} moved`);
    };
    const takeOutSelected = () => {
        const picked = items.filter((i) => selection.ids.has(i.id));
        const cards = picked.filter((i) => i.kind === "card").length;
        void actions.takeOut(
            picked.map((i) => i.id),
            cards === picked.length ? `${cards} cards removed` : cards ? `${picked.length - cards} photos and ${cards} cards taken out` : `${picked.length} photos taken out`
        );
    };
    const closeViewer = useCallback(() => onView(null), [onView]);
    const tools = useFlashbackViewerTools({
        photo: viewing === null ? undefined : photos[viewing],
        framing,
        takeOut: (photoId) => {
            const item = items.find((i) => i.kind === "photo" && i.photoId === photoId);
            if (item) void takeOut(item);
        },
        saveFraming: (photoId, request) => void saveFraming(photoId, request),
    });
    return (
        <>
            <SortableItems
                items={items}
                getKey={(p) => String(p.id)}
                onChange={(next, movedKey) => {
                    const before = items.map((p) => p.id);
                    const ids = withSelected(before, next.map((p) => p.id), Number(movedKey), selection.ids);
                    void actions.move(ids, selection.ids.size > 1 && selection.ids.has(Number(movedKey)) ? "Moved" : "Moved one place");
                }}
                layout="grid"
                carryAlong={(key) =>
                    selection.ids.size > 1 && selection.ids.has(Number(key)) ? items.filter((p) => selection.ids.has(p.id)).map((p) => String(p.id)) : []
                }
                onItemKey={(e, p) => {
                    if (e.key === "Enter") (selection.active ? selection.toggle(p.id) : p.kind === "photo" && onView(photoIndexOf(p.photoId)));
                    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
                        e.preventDefault(); // the browser would bookmark the page
                        void takeOut(p);
                    }
                }}
                sx={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, ${SIZE}px)`, gap: 0.5 }}
                renderItem={(p, i) => (
                    <Box
                        onClick={(e) => {
                            if (selection.active) (e.shiftKey ? selection.selectRange : selection.toggle)(p.id);
                            else if (p.kind === "photo") onView(photoIndexOf(p.photoId));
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
                            src={tileImage(p, photoById)}
                            alt={p.kind === "card" ? p.card.title : ""}
                            loading="lazy"
                            draggable={false}
                            style={{
                                width: SIZE,
                                height: SIZE,
                                // A card is 16:9 with its text in the middle: all of it shows, on black.
                                objectFit: p.kind === "card" ? "contain" : "cover",
                                background: p.kind === "card" ? "#000" : undefined,
                                display: "block",
                                transform: selection.ids.has(p.id) ? "scale(0.88)" : "none",
                                transition: "transform 0.1s",
                            }}
                        />
                        {p.kind === "card" && (
                            <TitleIcon
                                fontSize="small"
                                titleAccess="Card"
                                sx={{ position: "absolute", top: 4, right: 4, color: "common.white", bgcolor: "primary.main", borderRadius: 0.5, p: 0.25, boxShadow: 1 }}
                            />
                        )}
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
                            tooltip={p.kind === "card" ? "Remove the card (Ctrl+D)" : "Take out of the Flashback (Ctrl+D)"}
                            tooltipPortal={portalContainer}
                            onClick={(e) => {
                                e.stopPropagation();
                                void takeOut(p);
                            }}
                            sx={{
                                position: "absolute",
                                top: 2,
                                right: p.kind === "card" ? 30 : 2,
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
                    photoIds={items.map((p) => p.id).filter((id) => selection.ids.has(id))}
                    onDone={selection.clear}
                    allSelected={selection.ids.size === items.length}
                    onToggleAll={() => selection.setMany(items.map((p) => p.id), selection.ids.size !== items.length)}
                    extras={{
                        hide: ["tag", "album", "favorite", "delete", "rotate", "flashback"],
                        visible: (
                            <>
                                <BarAction label="To start" icon={<VerticalAlignTopIcon />} disabled={!selection.ids.size} onClick={() => void moveSelected("start")} />
                                <BarAction label="To end" icon={<VerticalAlignBottomIcon />} disabled={!selection.ids.size} onClick={() => void moveSelected("end")} />
                                <BarAction label="Take out" icon={<RemoveCircleOutlineIcon />} color="error" disabled={!selection.ids.size} onClick={takeOutSelected} />
                            </>
                        ),
                    }}
                />
            )}
            {viewing !== null && <ListPhotoViewer photos={photos} index={viewing} onChange={onView} onClose={closeViewer} tools={tools} title={title} />}
        </>
    );
};
