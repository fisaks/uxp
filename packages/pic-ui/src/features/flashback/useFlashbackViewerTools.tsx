import CropIcon from "@mui/icons-material/Crop";
import SubtitlesOutlinedIcon from "@mui/icons-material/SubtitlesOutlined";
import BookmarkAddOutlinedIcon from "@mui/icons-material/BookmarkAddOutlined";
import EditIcon from "@mui/icons-material/Edit";
import PlaylistRemoveIcon from "@mui/icons-material/PlaylistRemove";
import { Box, Button, TextField, useMediaQuery, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { skipToken } from "@reduxjs/toolkit/query";
import { flashbackBorderBox, flashbackBorderKey, DEFAULT_CAPTION_POSITION, FLASHBACK_CAPTION_POSITIONS, FlashbackCaptionPosition, FLASHBACK_CAPTION_MAX, FLASHBACK_CARD_TITLE_MAX, FlashbackBorder, FlashbackCard, FlashbackFramingRequest, FlashbackItem, FlashbackPhotoCaption, FlashbackPhotoFraming, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useRef, useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { ViewerTools } from "../viewer/PhotoViewer";
import { useGetPhotoInfoQuery } from "../timeline/timeline.api";
import { NO_FRAMING, canFrame, cutOf, isMovable } from "./framing";
import { CaptionPreview } from "./CaptionPreview";
import { FramingOverlay } from "./FramingOverlay";

const BAR_INSET = 72;
const NUDGE = 0.01;

/** Room kept under the card for the edit bar: one row on a wide screen, the two fields and the buttons on three on a phone. */
const CARD_BAR_INSET = 90;
const CARD_BAR_INSET_NARROW = 190;
const DRAFT_DELAY_MS = 350;

/** The card with the text typed so far, drawn by the server in the style of the Flashback: the picture the viewer shows while the text is edited. */
const draftUrl = (itemId: number, title: string, subline: string): string => {
    const query = new URLSearchParams({ title });
    if (subline.trim()) query.set("subline", subline);
    return apiUrl(`flashback/cards/${itemId}/draft/preview?${query.toString()}`);
};

/** Where the video's frame (16:9, or the window of the picture frame) is, as fractions of the shown photo (it can reach outside the photo: a portrait or a whole photo stands on a blurred background). */
const frameOf = (photo: TimelinePhoto, framing: FlashbackFramingRequest, frameAspect: number) => {
    if (canFrame(photo) && !framing.fit) {
        const cut = cutOf(photo, framing.focusX, framing.focusY, frameAspect);
        return { left: cut.x - cut.w / 2, top: cut.y - cut.h / 2, width: cut.w, height: cut.h };
    }
    const aspect = (photo.width ?? 1) / (photo.height ?? 1);
    const height = aspect < frameAspect ? 1 : aspect / frameAspect;
    const width = aspect < frameAspect ? frameAspect / aspect : 1;
    return { left: (1 - width) / 2, top: (1 - height) / 2, width, height };
};

const same = (a: FlashbackFramingRequest, b: FlashbackFramingRequest) => a.fit === b.fit && a.focusX === b.focusX && a.focusY === b.focusY;

/**
 * What the viewer gets when it is opened from a Flashback. On a photo: take it out (X), add a card in front of it (N), and framing (C): a faint
 * 16:9 outline while stepping, and a mode where the outline is dragged (or moved with the arrow keys) and Crop / Fit chosen, left with Done or
 * Cancel. On a card: edit its text (E or Enter) in a bar at the foot with the card itself as the live preview, add a card after it (N) and
 * remove it (X).
 */
export const useFlashbackViewerTools = ({
    item,
    photo,
    framing,
    captions,
    style,
    border,
    editRequest,
    takeOut,
    saveFraming,
    saveCard,
    saveCaption,
    addCard,
    onEditRequestHandled,
}: {
    /** The item shown: a photo or a card. */
    item: FlashbackItem | undefined;
    /** The photo of that item (undefined for a card). */
    photo: TimelinePhoto | undefined;
    framing: FlashbackPhotoFraming[];
    /** The photos that have text over them. */
    captions: FlashbackPhotoCaption[];
    /** The style of the Flashback (null = the default): the text is drawn in it. */
    style: string | null;
    /** The picture frame over the video (null = none): the outline and the text preview take the shape of its window. */
    border: FlashbackBorder | null;
    /** The id of a card that has just been made: it opens in edit mode when it is the one shown. */
    editRequest: number | null;
    onEditRequestHandled: () => void;
    takeOut: (item: FlashbackItem) => void;
    saveFraming: (photoId: number, request: FlashbackFramingRequest) => void;
    saveCard: (itemId: number, card: FlashbackCard) => Promise<void>;
    /** Sets the text over a photo; an empty text takes it away. */
    saveCaption: (photoId: number, text: string, position: FlashbackCaptionPosition) => Promise<void>;
    /** A card in front of a photo, after a card. */
    addCard: (item: FlashbackItem) => void;
}): ViewerTools => {
    const portalContainer = usePortalContainerRef();
    const narrow = useMediaQuery("(max-width: 700px)");
    const card = item?.kind === "card" ? item : undefined;
    const [cardEditing, setCardEditing] = useState(false);
    const [title, setTitle] = useState("");
    const [subline, setSubline] = useState("");
    const [draftText, setDraftText] = useState({ title: "", subline: "" });
    const titleInput = useRef<HTMLInputElement>(null);
    const startCard = () => {
        if (!card) return;
        setTitle(card.card.title);
        setSubline(card.card.subline ?? "");
        setDraftText({ title: card.card.title, subline: card.card.subline ?? "" });
        setCardEditing(true);
    };
    // Another item: the edit ends without saving.
    useEffect(() => setCardEditing(false), [item?.id]);
    // A card that was just made opens in edit mode.
    useEffect(() => {
        if (card && editRequest === card.id) {
            onEditRequestHandled();
            startCard();
        }
        // startCard reads the card, which is the one in editRequest
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [card?.id, editRequest]);
    // The text is selected when the mode starts (after a moment: the bar is not in the page before).
    useEffect(() => {
        if (!cardEditing) return;
        const timer = setTimeout(() => titleInput.current?.select(), 50);
        return () => clearTimeout(timer);
    }, [cardEditing]);
    // The picture follows the typing after a short pause.
    useEffect(() => {
        if (!cardEditing || !title.trim()) return;
        const timer = setTimeout(() => setDraftText({ title, subline }), DRAFT_DELAY_MS);
        return () => clearTimeout(timer);
    }, [cardEditing, title, subline]);
    const cardValid = title.trim().length > 0;
    const cardChanged = !!card && (title.trim() !== card.card.title || subline.trim() !== (card.card.subline ?? ""));
    const saveText = async () => {
        if (card && cardChanged && cardValid) await saveCard(card.id, subline.trim() ? { title: title.trim(), subline: subline.trim() } : { title: title.trim() });
    };
    const finishCard = async (then?: () => void) => {
        if (!cardValid) return;
        await saveText();
        setCardEditing(false);
        then?.();
    };
    const cardKeys = (e: React.KeyboardEvent) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        void finishCard();
    };
    const fieldSx = {
        flex: "1 1 220px", minWidth: 0,
        "& .MuiInputBase-input": { color: "common.white" },
        "& .MuiInputLabel-root": { color: "rgba(255,255,255,0.7)" },
        "& .MuiOutlinedInput-notchedOutline": { borderColor: "rgba(255,255,255,0.4)" },
    };

    // Text over the photo: typed in a bar, shown over the video's area by the server's own drawing. The photo's caption from the library is the first suggestion.
    const stored = photo ? captions.find((c) => c.photoId === photo.id) : undefined;
    const savedCaption = stored?.text ?? "";
    const savedPosition = stored?.position ?? DEFAULT_CAPTION_POSITION;
    const { data: info } = useGetPhotoInfoQuery(photo?.id ?? skipToken);
    const [captionEditing, setCaptionEditing] = useState(false);
    const [captionText, setCaptionText] = useState("");
    const [captionDraft, setCaptionDraft] = useState("");
    const [captionPosition, setCaptionPosition] = useState<FlashbackCaptionPosition>(DEFAULT_CAPTION_POSITION);
    const captionInput = useRef<HTMLInputElement>(null);
    const startCaption = () => {
        const start = savedCaption || info?.caption || "";
        setCaptionText(start);
        setCaptionDraft(start);
        setCaptionPosition(savedPosition);
        setCaptionEditing(true);
    };
    useEffect(() => setCaptionEditing(false), [photo?.id]);
    useEffect(() => {
        if (!captionEditing) return;
        const timer = setTimeout(() => captionInput.current?.select(), 50);
        return () => clearTimeout(timer);
    }, [captionEditing]);
    useEffect(() => {
        if (!captionEditing) return;
        const timer = setTimeout(() => setCaptionDraft(captionText), DRAFT_DELAY_MS);
        return () => clearTimeout(timer);
    }, [captionEditing, captionText]);
    const finishCaption = async () => {
        if (photo && (captionText.trim() !== savedCaption || (captionText.trim() && captionPosition !== savedPosition))) await saveCaption(photo.id, captionText.trim(), captionPosition);
        setCaptionEditing(false);
    };

    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState<FlashbackFramingRequest>(NO_FRAMING);
    // Another photo, or none: the mode ends without saving.
    useEffect(() => setEditing(false), [photo?.id]);

    const saved: FlashbackFramingRequest = (() => {
        const f = photo && framing.find((x) => x.photoId === photo.id);
        return f ? { fit: f.fit, focusX: f.focusX, focusY: f.focusY } : NO_FRAMING;
    })();
    const box = flashbackBorderBox(border);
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
        const cut = cutOf(photo, draft.focusX, draft.focusY, box.aspect);
        const next = cutOf(photo, cut.x + dx, cut.y + dy, box.aspect);
        setDraft({ fit: false, focusX: next.x, focusY: next.y });
    };

    if (card) {
        return {
            locked: cardEditing,
            bottomInset: cardEditing ? (narrow ? CARD_BAR_INSET_NARROW : CARD_BAR_INSET) : 0,
            previewOverride: cardEditing && draftText.title.trim() ? draftUrl(card.id, draftText.title, draftText.subline) : undefined,
            help: ["Flashback card: e or Enter changes its text (Enter saves), n adds a card after it, x removes it"],
            buttons: (
                <>
                    {(
                        <TooltipIconButton tooltip={cardEditing ? "Done (Enter)" : "Edit the text (E)"} tooltipPortal={portalContainer} sx={{ color: "common.white" }} onClick={() => (cardEditing ? void finishCard() : startCard())}>
                            <EditIcon color={cardEditing ? "primary" : "inherit"} />
                        </TooltipIconButton>
                    )}
                    {(
                        <TooltipIconButton tooltip="Add a card after this one (N)" tooltipPortal={portalContainer} sx={{ color: "common.white" }} onClick={() => addCard(card)}>
                            <BookmarkAddOutlinedIcon />
                        </TooltipIconButton>
                    )}
                    <TooltipIconButton tooltip="Remove the card (X)" tooltipPortal={portalContainer} sx={{ color: "common.white" }} onClick={() => takeOut(card)}>
                        <PlaylistRemoveIcon />
                    </TooltipIconButton>
                </>
            ),
            bar: cardEditing && (
                <Box
                    sx={{
                        position: "absolute",
                        bottom: 12,
                        left: 0,
                        right: 0,
                        mx: "auto",
                        width: "min(94%, 900px)",
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 1.5,
                        px: 2,
                        py: 1,
                        borderRadius: 2,
                        bgcolor: "rgba(0,0,0,0.75)",
                        color: "common.white",
                    }}
                >
                    <TextField
                        size="small"
                        label="Title"
                        value={title}
                        inputRef={titleInput}
                        onChange={(e) => setTitle(e.target.value)}
                        onKeyDown={cardKeys}
                        error={!cardValid}
                        slotProps={{ htmlInput: { maxLength: FLASHBACK_CARD_TITLE_MAX } }}
                        sx={fieldSx}
                    />
                    <TextField
                        size="small"
                        label="Subline (optional)"
                        value={subline}
                        onChange={(e) => setSubline(e.target.value)}
                        onKeyDown={cardKeys}
                        slotProps={{ htmlInput: { maxLength: FLASHBACK_CARD_TITLE_MAX } }}
                        sx={fieldSx}
                    />
                    {/* The two buttons stay together, on the right, whatever the width. */}
                    <Box sx={{ display: "flex", gap: 1, ml: "auto", flexShrink: 0 }}>
                        <Button size="small" onClick={() => setCardEditing(false)}>
                            Cancel
                        </Button>
                        <Button size="small" variant="contained" disabled={!cardValid} onClick={() => void finishCard()}>
                            Done
                        </Button>
                    </Box>
                </Box>
            ),
            onEscape: () => {
                if (!cardEditing) return false;
                setCardEditing(false);
                return true;
            },
            onKeyDown: (e) => {
                if (e.ctrlKey || e.metaKey || e.altKey || cardEditing) return false;
                const key = e.key.toLowerCase();
                if ((key === "e" || key === "enter") ) startCard();
                else if (key === "n" ) addCard(card);
                else if (key === "x") takeOut(card);
                else return false;
                return true;
            },
        };
    }

    const shownCaption = captionEditing ? captionDraft.trim() : savedCaption;
    const shownPosition = captionEditing ? captionPosition : savedPosition;
    return {
        locked: editing || captionEditing,
        status: label ?? undefined,
        trashNote: "This moves the photo to the Trash, it is not the same as taking it out of the Flashback (X). In the Trash it stays out of the video; restoring it puts it back in the Flashback.",
        bottomInset: editing ? BAR_INSET : captionEditing ? (narrow ? CARD_BAR_INSET : BAR_INSET) : 0,
        help: [
            "Flashback: t writes text over the photo, x takes the photo out of the Flashback (Undo shows), n adds a card in front of it, c frames it: drag the outline to choose what the 16:9 video keeps, or Fit whole photo",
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
                {photo && (
                    <TooltipIconButton tooltip={captionEditing ? "Done (Enter)" : "Text over the photo (T)"} tooltipPortal={portalContainer} sx={{ color: "common.white" }} onClick={() => (captionEditing ? void finishCaption() : startCaption())}>
                        <SubtitlesOutlinedIcon color={captionEditing || savedCaption ? "primary" : "inherit"} />
                    </TooltipIconButton>
                )}
                {item && (
                    <TooltipIconButton tooltip="Add a card in front of this photo (N)" tooltipPortal={portalContainer} sx={{ color: "common.white" }} onClick={() => addCard(item)}>
                        <BookmarkAddOutlinedIcon />
                    </TooltipIconButton>
                )}
                <TooltipIconButton
                    tooltip="Take out of the Flashback (X)"
                    tooltipPortal={portalContainer}
                    sx={{ color: "common.white" }}
                    onClick={() => item && takeOut(item)}
                >
                    <PlaylistRemoveIcon />
                </TooltipIconButton>
            </>
        ),
        overlay: photo && (
            <>
                {framable && (
                    <FramingOverlay
                        photo={photo}
                        framing={shown}
                        editing={editing}
                        aspect={box.aspect}
                        round={box.round}
                        onChange={(focusX, focusY) => setDraft((d) => ({ ...d, fit: false, focusX, focusY }))}
                    />
                )}
                {shownCaption && <CaptionPreview frame={frameOf(photo, shown, box.aspect)} text={shownCaption} position={shownPosition} style={`${style ?? ""}|${flashbackBorderKey(border)}`} />}
            </>
        ),
        bar: photo && captionEditing ? (
            <Box
                sx={{
                    position: "absolute",
                    bottom: 12,
                    left: 0,
                    right: 0,
                    mx: "auto",
                    width: "min(94%, 900px)",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 1.5,
                    px: 2,
                    py: 1,
                    borderRadius: 2,
                    bgcolor: "rgba(0,0,0,0.75)",
                    color: "common.white",
                }}
            >
                <TextField
                    size="small"
                    label="Text over the photo"
                    value={captionText}
                    inputRef={captionInput}
                    onChange={(e) => setCaptionText(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        void finishCaption();
                    }}
                    slotProps={{ htmlInput: { maxLength: FLASHBACK_CAPTION_MAX } }}
                    sx={fieldSx}
                />
                {/* Where the text goes in the video's frame: a 3 x 3 grid, the place chosen is filled. */}
                <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 14px)", gap: "3px", flexShrink: 0 }} role="radiogroup" aria-label="Place of the text">
                    {FLASHBACK_CAPTION_POSITIONS.map((p) => (
                        <Box
                            key={p.id}
                            role="radio"
                            aria-checked={captionPosition === p.id}
                            aria-label={p.id.replace("-", " ")}
                            title={p.id.replace("-", " ")}
                            onClick={() => setCaptionPosition(p.id)}
                            sx={{
                                width: 14,
                                height: 14,
                                borderRadius: 0.5,
                                cursor: "pointer",
                                border: "1px solid rgba(255,255,255,0.6)",
                                bgcolor: captionPosition === p.id ? "primary.main" : "transparent",
                            }}
                        />
                    ))}
                </Box>
                <Box sx={{ display: "flex", gap: 1, ml: "auto", flexShrink: 0 }}>
                    <Button size="small" onClick={() => setCaptionEditing(false)}>
                        Cancel
                    </Button>
                    <Button size="small" variant="contained" onClick={() => void finishCaption()}>
                        {captionText.trim() ? "Done" : savedCaption ? "Remove text" : "Done"}
                    </Button>
                </Box>
            </Box>
        ) : (
            photo && editing && (
            <Box
                sx={{
                    position: "absolute",
                    bottom: 12,
                    left: 0,
                    right: 0,
                    mx: "auto",
                    width: "fit-content",
                    maxWidth: "94%",
                    // One row on a phone: the sentence and the long labels are left out there.
                    flexWrap: { xs: "nowrap", sm: "wrap" },
                    justifyContent: "center",
                    display: "flex",
                    alignItems: "center",
                    gap: { xs: 0.5, sm: 1.5 },
                    px: { xs: 1, sm: 2 },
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
                        <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                            Fit whole photo
                        </Box>
                        <Box component="span" sx={{ display: { xs: "inline", sm: "none" } }}>
                            Fit
                        </Box>
                    </ToggleButton>
                </ToggleButtonGroup>
                <Typography variant="body2" sx={{ display: { xs: "none", sm: "block" } }}>
                    {draft.fit
                        ? "The whole photo on a blurred background."
                        : isMovable(photo, box.aspect)
                          ? "Drag the outline to choose what is kept."
                          : border ? "Already the shape of the frame, nothing is cut." : "Already 16:9, nothing is cut."}
                </Typography>
                <Button size="small" disabled={same(draft, NO_FRAMING)} onClick={() => setDraft(NO_FRAMING)}>
                    Reset
                </Button>
                <Button size="small" onClick={() => setEditing(false)}>
                    Cancel
                </Button>
                <Button size="small" variant="contained" onClick={done}>
                    Done
                    <Box component="span" sx={{ display: { xs: "none", sm: "inline" }, ml: 0.5 }}>
                        (C)
                    </Box>
                </Button>
            </Box>
            )
        ),
        onEscape: () => {
            if (captionEditing) {
                setCaptionEditing(false);
                return true;
            }
            if (!editing) return false;
            setEditing(false);
            return true;
        },
        onKeyDown: (e) => {
            if (!photo || e.ctrlKey || e.metaKey || e.altKey || captionEditing) return false;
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
            if (key === "t") startCaption();
            else if (key === "c" && framable) start();
            else if (key === "x" && item) takeOut(item);
            else if (key === "n" && item) addCard(item);
            else return false;
            return true;
        },
    };
};
