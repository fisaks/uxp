import CloseIcon from "@mui/icons-material/Close";
import RemoveCircleOutlineIcon from "@mui/icons-material/RemoveCircleOutline";
import VerticalAlignBottomIcon from "@mui/icons-material/VerticalAlignBottom";
import VerticalAlignTopIcon from "@mui/icons-material/VerticalAlignTop";
import AddIcon from "@mui/icons-material/Add";
import BookmarkAddOutlinedIcon from "@mui/icons-material/BookmarkAddOutlined";
import SubtitlesOutlinedIcon from "@mui/icons-material/SubtitlesOutlined";
import TitleIcon from "@mui/icons-material/Title";
import { Box } from "@mui/material";
import { DEFAULT_CAPTION_POSITION, FlashbackCaptionPosition, FlashbackDetail, FlashbackFramingRequest, FlashbackItem, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect, useState } from "react";
import { BarAction, SelectionActionBar } from "../selection/SelectionActionBar";
import { Selection } from "../selection/useSelection";
import { useUndo } from "../../common/UndoProvider";
import { apiUrl } from "../../api/pic-urls";
import { ListPhotoViewer } from "../viewer/PhotoViewer";
import { ViewerPhoto } from "../viewer/PhotoStage";
import { useSetFlashbackCaptionMutation, useSetFlashbackFramingMutation } from "./flashback.api";
import { isChapterSelection, useFlashbackItemActions } from "./useFlashbackItemActions";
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

/** A strip over the gap beside a tile: hovering it shows a "+", which makes a card right there. */
const GapAdd = ({ side, onAdd }: { side: "left" | "right"; onAdd: () => void }) => {
    const portalContainer = usePortalContainerRef();
    return (
        <Box
            className="gap"
            sx={{ position: "absolute", [side]: -8, top: 0, bottom: 0, width: 12, zIndex: 2, display: "flex", alignItems: "center", justifyContent: "center", opacity: 0, transition: "opacity 0.1s" }}
        >
            <TooltipIconButton
                size="small"
                tooltip="Add a card here"
                tooltipPortal={portalContainer}
                onClick={(e) => {
                    e.stopPropagation();
                    onAdd();
                }}
                sx={{ p: 0.25, color: "primary.contrastText", bgcolor: "primary.main", boxShadow: 2, "&:hover": { bgcolor: "primary.dark" } }}
            >
                <AddIcon fontSize="small" />
            </TooltipIconButton>
        </Box>
    );
};

/** The photos and cards of the project in video order: drag one to move it, the cross takes it out, a click opens a photo in the viewer (zoom, the original). */
export const FlashbackPhotos = ({
    detail,
    actions,
    viewing,
    onView,
    selection,
    title,
    gapAdd,
}: {
    /** The "+" between tiles (it shows on hover, so a computer only). */
    gapAdd: boolean;
    /** The name of the Flashback, shown in the viewer. */
    title?: string;
    /** Which items are selected (the page owns it: the header has the button that starts selecting). */
    selection: Selection;
    detail: FlashbackDetail;
    actions: ReturnType<typeof useFlashbackItemActions>;
    /** The index (among the items) of the photo or card open in the viewer, if any (the page leaves its own keys alone then). */
    viewing: number | null;
    onView: (index: number | null) => void;
}) => {
    const { photos, items, framing } = detail;
    const [setFraming] = useSetFlashbackFramingMutation();
    const photoById = new Map(photos.map((p) => [p.id, p]));
    const captionByPhoto = new Map(detail.captions.map((c) => [c.photoId, c.text]));
    const itemIndexOf = (itemId: number) => items.findIndex((i) => i.id === itemId);
    /** What the viewer steps through: the photos and the cards in video order. A card is a picture with its own URL (and a negative id, so it cannot be taken for a photo). */
    const viewerList: ViewerPhoto[] = items.map((i) =>
        i.kind === "photo"
            ? (photoById.get(i.photoId) as ViewerPhoto)
            : { id: -i.id, sha256: i.version, width: 1920, height: 1080, takenAt: "", cardUrl: apiUrl(`flashback/cards/${i.id}/image/preview?v=${i.version}`) }
    );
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
    const [setCaptionMutation] = useSetFlashbackCaptionMutation();
    /** Saves the text over a photo (empty: takes it away); Undo puts the old text back. */
    const saveCaption = async (photoId: number, text: string, position: FlashbackCaptionPosition) => {
        const before = detail.captions.find((c) => c.photoId === photoId);
        await setCaptionMutation({ photoId, text, position }).unwrap();
        showUndo(text ? "Text saved" : "Text removed", async () => {
            await setCaptionMutation({ photoId, text: before?.text ?? "", position: before?.position ?? DEFAULT_CAPTION_POSITION }).unwrap();
        });
    };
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
    /** A card just made: the viewer opens on it, in edit mode, as soon as the list has it. */
    const [openCard, setOpenCard] = useState<number | null>(null);
    const [editRequest, setEditRequest] = useState<number | null>(null);
    useEffect(() => {
        if (openCard === null) return;
        const at = itemIndexOf(openCard);
        if (at < 0) return;
        setOpenCard(null);
        setEditRequest(openCard);
        onView(at);
        // itemIndexOf reads `items`
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openCard, items]);
    /** A card in the gap in front of an item, then it opens in the viewer. */
    const addCardBefore = async (itemId: number) => {
        const id = await actions.addCardBefore(itemId);
        if (id > 0) setOpenCard(id);
    };
    const addCardAfter = async (itemId: number) => {
        const id = await actions.addCardAfter(itemId);
        if (id > 0) setOpenCard(id);
    };
    const makeChapter = async () => {
        const id = await actions.makeChapter(selection.ids);
        if (id > 0) {
            selection.clear();
            setOpenCard(id);
        }
    };
    const chapterReady = isChapterSelection(items, selection.ids);
    const closeViewer = useCallback(() => onView(null), [onView]);
    const current = viewing === null ? undefined : items[viewing];
    const tools = useFlashbackViewerTools({
        item: current,
        photo: current?.kind === "photo" ? photoById.get(current.photoId) : undefined,
        framing,
        captions: detail.captions,
        style: detail.style,
        border: detail.border,
        editRequest,
        onEditRequestHandled: () => setEditRequest(null),
        takeOut: (item) => void takeOut(item),
        saveFraming: (photoId, request) => void saveFraming(photoId, request),
        saveCard: (itemId, card) => actions.editCard(itemId, card),
        saveCaption,
        addCard: (item) => void (item.kind === "card" ? actions.addCardAfter(item.id) : actions.addCardBefore(item.id)).then((id) => id > 0 && setOpenCard(id)),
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
                    if (e.key === "Enter") (selection.active ? selection.toggle(p.id) : onView(itemIndexOf(p.id)));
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
                            else onView(itemIndexOf(p.id));
                        }}
                        sx={{
                            position: "relative",
                            width: SIZE,
                            height: SIZE,
                            "&:hover .remove, &:hover .check": { opacity: 1 },
                            "& .gap:hover, & .gap:focus-within": { opacity: 1 },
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
                        {p.kind === "photo" && captionByPhoto.has(p.photoId) && (
                            <SubtitlesOutlinedIcon
                                fontSize="small"
                                titleAccess={captionByPhoto.get(p.photoId)}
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
                        {gapAdd && !selection.active && (
                            <>
                                <GapAdd side="left" onAdd={() => void addCardBefore(p.id)} />
                                {/* After the last item too: a card at the very end. */}
                                {i === items.length - 1 && <GapAdd side="right" onAdd={() => void addCardAfter(p.id)} />}
                            </>
                        )}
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
                                {chapterReady && <BarAction label="Make chapter" icon={<BookmarkAddOutlinedIcon />} onClick={() => void makeChapter()} />}
                                <BarAction label="Take out" icon={<RemoveCircleOutlineIcon />} color="error" disabled={!selection.ids.size} onClick={takeOutSelected} />
                            </>
                        ),
                    }}
                />
            )}
            {viewing !== null && <ListPhotoViewer photos={viewerList} index={viewing} onChange={onView} onClose={closeViewer} tools={tools} title={title} />}
        </>
    );
};
