import AddIcon from "@mui/icons-material/Add";
import RemoveIcon from "@mui/icons-material/Remove";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import CloseIcon from "@mui/icons-material/Close";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import FavoriteIcon from "@mui/icons-material/Favorite";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import PhotoAlbumOutlinedIcon from "@mui/icons-material/PhotoAlbumOutlined";
import {
    Autocomplete,
    Box,
    Button,
    Chip,
    Dialog,
    Menu,
    MenuItem,
    TextField,
    Typography,
    useMediaQuery,
} from "@mui/material";
import { RedEyeStrength, TimelineDay, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PhotoStage, ViewerPhoto, PhotoStageHandle } from "./PhotoStage";
import { Slideshow } from "../slideshow/Slideshow";
import { useTimelineSlideshow } from "../slideshow/useTimelineSlideshow";
import { useRotate } from "../selection/useRotate";
import { ADJUST_PANEL_HEIGHT, AdjustPanel } from "./AdjustPanel";
import { useRedEye } from "./useRedEye";
import { AlbumPickerMenu } from "../../common/AlbumPickerMenu";
import { FLASHBACK_LABEL, useAddToFlashback } from "../flashback/useAddToFlashback";
import { HelpDialog } from "../../common/HelpDialog";
import { useMoveToTrash } from "../selection/useMoveToTrash";
import { PromptDialog } from "../../common/PromptDialog";
import { useUndo } from "../../common/UndoProvider";
import { apiUrl } from "../../api/pic-urls";
import {
    useAddAlbumPhotosMutation,
    useCreateAlbumMutation,
    useGetAlbumNamesQuery,
    useRemoveAlbumPhotoMutation,
    useGetPhotoInfoQuery,
    useGetTimelineDayQuery,
    useGetTagsQuery,
    useAddTagMutation,
    useRemoveTagMutation,
    useSetCaptionMutation,
    useSetFavoriteMutation,
} from "../timeline/timeline.api";

const RED_EYE_STRENGTH_NAMES = ["Very gentle", "Gentle", "Normal", "Strong", "Strongest"];
/** The circle sizes of the bar, as a fraction of the long side (about 4, 7, 9 and 14 px on a 2272 px photo). Auto (0) finds the red area itself. */
const RED_EYE_SIZES = [undefined, 0.002, 0.003, 0.004, 0.006];
const RED_EYE_SIZE_NAMES = ["Auto", "Small", "Medium", "Large", "Very large"];

export type ViewerPosition = { date: string; index: number };

/**
 * What a page can add to the viewer for the photo it shows (the Flashback page: framing and taking a photo out). The page keeps the state;
 * the viewer only draws the parts and asks the keys.
 */
export type ViewerTools = {
    /** A short word about the photo ("Whole photo"): in the top bar next to the buttons, on a phone (no room there) in the pill under it. */
    status?: string;
    /** Buttons for the top bar, before the usual ones. */
    buttons?: React.ReactNode;
    /** Drawn over the photo itself: it moves and zooms with the photo. Fills its box. */
    overlay?: React.ReactNode;
    /** A bar at the foot of the viewer (like the red-eye bar). */
    bar?: React.ReactNode;
    /** A tool mode has the photo: swipe, zoom and taps are off and the bars stay. */
    locked?: boolean;
    /** A picture shown instead of the current one (the card being edited, drawn with the text typed so far). */
    previewOverride?: string;
    /** Pixels kept free at the foot of the photo (for `bar`). */
    bottomInset?: number;
    /** Every key (except Esc) first; true when the tool used it. Not called with a menu or picker open. */
    onKeyDown?: (e: KeyboardEvent) => boolean;
    /** Esc first; true when the tool used it (a mode was left), so the viewer stays open. */
    onEscape?: () => boolean;
    /** More lines for "How to use". */
    help?: string[];
    /** Move to the Trash always asks, and the question says this (a page where the Trash can be mistaken for taking the photo out of a list). */
    trashNote?: string;
};

type Props = {
    position: ViewerPosition;
    /** Every day of the timeline, newest first (the order of the grid). */
    days: TimelineDay[];
    onChange: (position: ViewerPosition) => void;
    onClose: () => void;
};

const formatSize = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} kB`);

/**
 * Everything about the photo in one panel: caption (pencil edits, saved on blur or Enter), tags (x removes, "Add tags" opens the picker)
 * and the file details. A side panel on wide screens, a bottom sheet on phones. In the Trash it is read only.
 */
const InfoPanel = ({
    photoId,
    readOnly,
    onClose,
    onOpenTag,
    onOpenAlbum,
}: {
    photoId: number;
    readOnly?: boolean;
    onClose: () => void;
    onOpenTag: (tagId: number) => void;
    onOpenAlbum: (albumId: number) => void;
}) => {
    const portalContainer = usePortalContainerRef();
    const { data } = useGetPhotoInfoQuery(photoId);
    const [setCaption] = useSetCaptionMutation();
    const [removeTag] = useRemoveTagMutation();
    const [addTag] = useAddTagMutation();
    const { data: allTags } = useGetTagsQuery();
    const showUndo = useUndo();
    const [tagInput, setTagInput] = useState("");
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState("");
    // A new photo: leave caption editing of the old one.
    useEffect(() => setEditing(false), [photoId]);

    const saveCaption = () => {
        setEditing(false);
        if (data && text.trim() !== (data.caption ?? "")) void setCaption({ id: photoId, caption: text });
    };
    const addByName = (name: string | null) => {
        const text = name?.trim();
        setTagInput("");
        if (text) void addTag({ id: photoId, name: text });
    };
    // Tags this photo does not have yet, the most used first: they go in the field's list and as one tap chips.
    const missing = (allTags ?? []).filter((t) => !data?.tags.some((x) => x.id === t.id)).sort((a, b) => b.count - a.count);
    const rows: [string, string][] = data
        ? [
              [
                  "Taken",
                  `${new Date(data.takenAt).toLocaleString()}${data.takenAtSource === "mtime" ? " (guessed)" : data.takenAtSource === "manual" ? " (set by hand)" : ""}`,
              ],
              ["Camera", data.cameraModel ?? "-"],
              ["Size", data.width && data.height ? `${data.width} × ${data.height}` : "-"],
              ...(data.rotation ? [["Turned", `${data.rotation}° clockwise`] as [string, string]] : []),
              ["File", `${formatSize(data.size)}, ${data.mimeType}`],
              ["Path", data.relPath],
          ]
        : [];

    return (
        <Box
            sx={{
                position: "absolute",
                zIndex: 1,
                bgcolor: "rgba(0,0,0,0.85)",
                color: "common.white",
                overflowY: "auto",
                p: 2,
                // Phone: sheet along the bottom. Wide screen: column on the right.
                left: { xs: 0, sm: "auto" },
                right: 0,
                bottom: 0,
                top: { xs: "auto", sm: 0 },
                maxHeight: { xs: "60%", sm: "none" },
                width: { xs: "auto", sm: 340 },
            }}
        >
            <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
                <Typography variant="h6" sx={{ flex: 1 }}>
                    Information
                </Typography>
                <TooltipIconButton tooltip="Close" tooltipPortal={portalContainer} sx={{ color: "common.white" }} onClick={onClose}>
                    <CloseIcon />
                </TooltipIconButton>
            </Box>
            {data && (
                <>
                    {editing ? (
                        <TextField
                            autoFocus
                            fullWidth
                            multiline
                            size="small"
                            value={text}
                            onChange={(e) => setText(e.target.value)}
                            onBlur={saveCaption}
                            onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    saveCaption();
                                } else if (e.key === "Escape") {
                                    e.stopPropagation();
                                    setEditing(false);
                                }
                            }}
                            slotProps={{ input: { sx: { color: "common.white" } } }}
                        />
                    ) : (
                        <Box sx={{ display: "flex", alignItems: "flex-start" }}>
                            <Typography
                                variant="body1"
                                sx={{ flex: 1, opacity: data.caption ? 1 : 0.5, whiteSpace: "pre-wrap", wordBreak: "break-word" }}
                            >
                                {data.caption ?? "No caption"}
                            </Typography>
                            {!readOnly && (
                                <TooltipIconButton
                                    tooltip="Edit the caption"
                                    tooltipPortal={portalContainer}
                                    sx={{ color: "common.white" }}
                                    onClick={() => {
                                        setText(data.caption ?? "");
                                        setEditing(true);
                                    }}
                                >
                                    <EditOutlinedIcon />
                                </TooltipIconButton>
                            )}
                        </Box>
                    )}
                    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.5, my: 1.5 }}>
                        {data.tags.map((t) => (
                            <Chip
                                key={t.id}
                                label={t.name}
                                size="small"
                                onClick={() => onOpenTag(t.id)}
                                onDelete={
                                    readOnly
                                        ? undefined
                                        : async () => {
                                              await removeTag({ id: photoId, tagId: t.id }).unwrap();
                                              showUndo(`Removed the tag ${t.name}`, () => addTag({ id: photoId, name: t.name }).unwrap());
                                          }
                                }
                                sx={{ color: "common.white" }}
                            />
                        ))}
                        {!data.tags.length && (
                            <Typography variant="body2" sx={{ opacity: 0.5 }}>
                                No tags
                            </Typography>
                        )}
                    </Box>
                    {!readOnly && (
                        <>
                            <Autocomplete
                                freeSolo
                                clearOnBlur
                                size="small"
                                options={missing.map((t) => t.name)}
                                inputValue={tagInput}
                                onInputChange={(_e, value) => setTagInput(value)}
                                value={null}
                                onChange={(_e, value) => addByName(value)}
                                slotProps={{ popper: { container: portalContainer.current } }}
                                renderInput={(params) => (
                                    <TextField {...params} placeholder="Add a tag (Enter)" sx={{ input: { color: "common.white" } }} />
                                )}
                            />
                            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 1, mb: 1.5 }}>
                                {missing.slice(0, 8).map((t) => (
                                    <Chip
                                        key={t.id}
                                        label={`+ ${t.name}`}
                                        size="small"
                                        variant="outlined"
                                        onClick={() => addByName(t.name)}
                                        sx={{ color: "common.white" }}
                                    />
                                ))}
                            </Box>
                        </>
                    )}
                    {data.albums.length > 0 && (
                        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.5, mb: 1.5 }}>
                            <Typography variant="body2">
                                <b>Albums:</b>
                            </Typography>
                            {data.albums.map((a) => (
                                <Chip
                                    key={a.id}
                                    label={a.name}
                                    size="small"
                                    variant="outlined"
                                    onClick={() => onOpenAlbum(a.id)}
                                    sx={{ color: "common.white" }}
                                />
                            ))}
                        </Box>
                    )}
                    {rows.map(([label, value]) => (
                        <Typography key={label} variant="body2" sx={{ wordBreak: "break-all" }}>
                            <b>{label}:</b> {value}
                        </Typography>
                    ))}
                </>
            )}
        </Box>
    );
};

/** Button with a menu of the albums: a tick shows where the photo is, a click adds or removes it. "New album…" on top makes a new album with the photo in it. */
const AlbumButton = ({ photoId, onHold, keyRef }: { photoId: number; onHold: (open: boolean) => void; /** Set to a function that opens the menu, for the key. */ keyRef: React.MutableRefObject<(() => void) | undefined> }) => {
    const { data } = useGetPhotoInfoQuery(photoId);
    const { data: albums } = useGetAlbumNamesQuery();
    const [addPhotos] = useAddAlbumPhotosMutation();
    const [removePhoto] = useRemoveAlbumPhotoMutation();
    const [createAlbum] = useCreateAlbumMutation();
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const buttonBox = useRef<HTMLSpanElement>(null);
    keyRef.current = () => setAnchor(buttonBox.current);
    const [naming, setNaming] = useState(false);
    // The bars stay while the menu or the name dialog is open.
    useEffect(() => {
        onHold(!!anchor || naming);
        return () => onHold(false);
    }, [anchor, naming, onHold]);
    const inAlbum = (id: number) => !!data?.albums.some((a) => a.id === id);
    const create = async (name: string) => {
        setNaming(false);
        const album = await createAlbum({ name }).unwrap();
        void addPhotos({ id: album.id, photoIds: [photoId] });
    };
    return (
        <>
            <span ref={buttonBox}>
                <TooltipIconButton
                    tooltip="Add to an album (A)"
                    tooltipPortal={portalContainer}
                    sx={{ color: "common.white" }}
                    disabled={!data}
                    onClick={(e) => setAnchor(e.currentTarget)}
                >
                    <PhotoAlbumOutlinedIcon />
                </TooltipIconButton>
            </span>
            <AlbumPickerMenu
                anchor={anchor}
                albums={albums}
                checked={inAlbum}
                onPick={(a) => {
                    if (inAlbum(a.id)) void removePhoto({ id: a.id, photoId });
                    else void addPhotos({ id: a.id, photoIds: [photoId] });
                    setAnchor(null);
                }}
                onNew={() => {
                    setAnchor(null);
                    setNaming(true);
                }}
                onClose={() => setAnchor(null)}
            />
            {naming && <PromptDialog title="New album" label="Name of the album" btnConfirm="Create" onSubmit={(name) => void create(name)} onCancel={() => setNaming(false)} />}
        </>
    );
};

/** Button with a menu of the tags, like the album button: a tick shows the tags the photo has, a click adds or removes one. */
const TagButton = ({ photoId, onHold, keyRef }: { photoId: number; onHold: (open: boolean) => void; /** Set to a function that opens the menu, for the key. */ keyRef: React.MutableRefObject<(() => void) | undefined> }) => {
    const { data } = useGetPhotoInfoQuery(photoId);
    const { data: tags } = useGetTagsQuery();
    const [addTag] = useAddTagMutation();
    const [removeTag] = useRemoveTagMutation();
    const showUndo = useUndo();
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const buttonBox = useRef<HTMLSpanElement>(null);
    keyRef.current = () => setAnchor(buttonBox.current);
    const [naming, setNaming] = useState(false);
    // The bars stay while the menu or the name dialog is open.
    useEffect(() => {
        onHold(!!anchor || naming);
        return () => onHold(false);
    }, [anchor, naming, onHold]);
    const hasTag = (id: number) => !!data?.tags.some((t) => t.id === id);
    return (
        <>
            <span ref={buttonBox}>
                <TooltipIconButton
                    tooltip="Tags (T)"
                    tooltipPortal={portalContainer}
                    sx={{ color: "common.white" }}
                    disabled={!data}
                    onClick={(e) => setAnchor(e.currentTarget)}
                >
                    <LocalOfferOutlinedIcon />
                </TooltipIconButton>
            </span>
            <AlbumPickerMenu
                noun="tag"
                anchor={anchor}
                albums={tags}
                checked={hasTag}
                onPick={(t) => {
                    if (hasTag(t.id)) {
                        void removeTag({ id: photoId, tagId: t.id })
                            .unwrap()
                            .then(() => showUndo(`Removed the tag ${t.name}`, () => addTag({ id: photoId, name: t.name }).unwrap()));
                    } else void addTag({ id: photoId, name: t.name });
                    setAnchor(null);
                }}
                onNew={() => {
                    setAnchor(null);
                    setNaming(true);
                }}
                onClose={() => setAnchor(null)}
            />
            {naming && (
                <PromptDialog
                    title="New tag"
                    label="Name of the tag"
                    btnConfirm="Add"
                    onSubmit={(name) => {
                        setNaming(false);
                        void addTag({ id: photoId, name });
                    }}
                    onCancel={() => setNaming(false)}
                />
            )}
        </>
    );
};

const FavoriteButton = ({ photoId, keyRef }: { photoId: number; keyRef: React.MutableRefObject<(() => void) | undefined> }) => {
    const portalContainer = usePortalContainerRef();
    const { data } = useGetPhotoInfoQuery(photoId);
    const [setFavorite] = useSetFavoriteMutation();
    keyRef.current = () => {
        if (data) void setFavorite({ id: photoId, favorite: !data.favorite });
    };
    return (
        <TooltipIconButton
            tooltip="Favorite (F)"
            tooltipPortal={portalContainer}
            sx={{ color: "common.white" }}
            disabled={!data}
            onClick={() => void setFavorite({ id: photoId, favorite: !data?.favorite })}
        >
            {data?.favorite ? <FavoriteIcon color="error" /> : <FavoriteBorderIcon />}
        </TooltipIconButton>
    );
};

type Neighbour = { position: ViewerPosition; photo: TimelinePhoto };

/** Full screen view of one photo with arrows, keys and swipe. Moves on through the days like the grid reads (day by day, oldest first inside a day). */
export const PhotoViewer = ({ position, days, onChange, onClose }: Props) => {
    const dayIndex = days.findIndex((d) => d.date === position.date);
    // The grid shows newest days first, so the day after this one in reading order is the next in the list.
    const afterDate = days[dayIndex + 1]?.date;
    const beforeDate = days[dayIndex - 1]?.date;
    const { data: current } = useGetTimelineDayQuery(position.date);
    const { data: afterDay } = useGetTimelineDayQuery(afterDate ?? "", { skip: !afterDate });
    const { data: beforeDay } = useGetTimelineDayQuery(beforeDate ?? "", { skip: !beforeDate });

    const photo = current?.[position.index];
    const next: Neighbour | undefined =
        current && position.index + 1 < current.length
            ? { position: { date: position.date, index: position.index + 1 }, photo: current[position.index + 1] }
            : afterDate && afterDay?.length
              ? { position: { date: afterDate, index: 0 }, photo: afterDay[0] }
              : undefined;
    const previous: Neighbour | undefined =
        current && position.index > 0
            ? { position: { date: position.date, index: position.index - 1 }, photo: current[position.index - 1] }
            : beforeDate && beforeDay?.length
              ? { position: { date: beforeDate, index: beforeDay.length - 1 }, photo: beforeDay[beforeDay.length - 1] }
              : undefined;

    // The photo shown was moved to the Trash and the day got shorter: go on to what follows it (or what comes before), else close.
    useEffect(() => {
        if (!current || photo) return;
        if (dayIndex < 0) return onClose();
        if (afterDate && !afterDay) return;
        if (afterDay?.length) return onChange({ date: afterDate as string, index: 0 });
        if (current.length) return onChange({ date: position.date, index: current.length - 1 });
        if (beforeDate && !beforeDay) return;
        if (beforeDay?.length) return onChange({ date: beforeDate as string, index: beforeDay.length - 1 });
        onClose();
    }, [current, photo, dayIndex, afterDate, afterDay, beforeDate, beforeDay, position.date, onChange, onClose]);

    const slideshow = useTimelineSlideshow();
    return (
        <>
            <ViewerFrame
                photo={photo}
                next={next?.photo}
                previous={previous?.photo}
                onNext={next && (() => onChange(next.position))}
                onPrevious={previous && (() => onChange(previous.position))}
                onClose={onClose}
                onSlideshow={() => void slideshow.startFromDay(position.date, position.index)}
            />
            {slideshow.playing && (
                <Slideshow photos={slideshow.playing.photos} startIndex={slideshow.playing.startIndex} onClose={slideshow.close} />
            )}
        </>
    );
};

/** The same viewer over a flat list of photos (search, favorites, tags, album), in the order of the grid. */
export const ListPhotoViewer = ({
    photos,
    index,
    onChange,
    onClose,
    inTrash,
    tools,
    title,
}: {
    /** Name of what is being stepped through (the album, the tag, the Flashback): shown next to the counter where there is room. */
    title?: string;
    photos: ViewerPhoto[];
    index: number;
    onChange: (index: number) => void;
    onClose: () => void;
    inTrash?: boolean;
    tools?: ViewerTools;
}) => {
    // The photo shown left the list (moved to the Trash): the one after it takes its place, at the end the one before.
    useEffect(() => {
        if (index < photos.length) return;
        if (photos.length) onChange(photos.length - 1);
        else onClose();
    }, [index, photos.length, onChange, onClose]);
    const [slideshowFrom, setSlideshowFrom] = useState<number | null>(null);
    return (
        <>
            <ViewerFrame
                inTrash={inTrash}
                tools={tools}
                counter={{ index, total: photos.length, title }}
                photo={photos[index]}
                next={photos[index + 1]}
                previous={photos[index - 1]}
                onNext={index + 1 < photos.length ? () => onChange(index + 1) : undefined}
                onPrevious={index > 0 ? () => onChange(index - 1) : undefined}
                onClose={onClose}
                onSlideshow={() => setSlideshowFrom(index)}
            />
            {slideshowFrom !== null && <ListSlideshow photos={photos} from={slideshowFrom} onClose={() => setSlideshowFrom(null)} />}
        </>
    );
};

/** The slideshow of a list that can hold cards (a Flashback): only the real photos are shown, from the one at or after `from`. */
const ListSlideshow = ({ photos, from, onClose }: { photos: ViewerPhoto[]; from: number; onClose: () => void }) => {
    const real = photos.filter((p) => !p.cardUrl);
    // The number of photos in front of `from` is the place of the first photo from there on (a card in `from` leaves it to the next photo).
    const start = photos.slice(0, from).filter((p) => !p.cardUrl).length;
    if (!real.length) return null;
    return <Slideshow photos={real} startIndex={Math.min(start, real.length - 1)} onClose={onClose} />;
};

const CHROME_HIDE_MS = 3500;

const TOUCH_HELP = [
    "Swipe sideways: previous or next photo",
    "Pinch, or double-tap: zoom in and out",
    "Drag a zoomed photo to move it",
    "Tap the photo: show or hide the buttons",
    "More > Fix red eye: zoom in, then tap the red in each eye",
    "More > Adjust: brightness, contrast, warmth and sharpness sliders",
];
const DESKTOP_HELP = [
    "← →: previous or next photo (move the photo while zoomed)",
    "+ and -: zoom in and out",
    "0: fit to the screen, 1: actual size",
    "↑ ↓: move a zoomed photo",
    "Mouse wheel or double-click: zoom, drag to move or swipe",
    "i: show or hide the information",
    "f: favorite, t: tags, a: albums",
    ", and .: rotate left and right",
    "r: fix red eye (zoom in, click the red of each eye, Ctrl+Z takes back the last fix, r or Esc to leave)",
    "e: adjust brightness, contrast, warmth and sharpness (Auto lifts a dark photo, Reset takes it away, e or Esc to leave)",
    "m: add to Flashback (a photo story with music)",
    "l: show in the timeline, s: slideshow from here, o: open the original, h: this help, Ctrl+D: move to the Trash",
    "Slideshow keys: Space play or pause, ← → previous or next, S shuffle, R repeat, C caption and date, E effect, 1 2 3 seconds per photo, Esc close",
    "Esc: close (or leave Fix red eye or Adjust)",
];

const ViewerHelp = ({ onClose, more = [] }: { onClose: () => void; more?: string[] }) => (
    <HelpDialog title="Viewing photos" sections={{ touch: [...TOUCH_HELP, ...more], desktop: [...DESKTOP_HELP, ...more] }} onClose={onClose} />
);

/** Delete: the photo goes to the Trash (after a question when it is in an album, has a tag or is a favorite), Undo (same snackbar as the grids) brings it back. */
const DeleteButton = ({ photoId, keyRef, note }: { photoId: number; keyRef: React.MutableRefObject<(() => void) | undefined>; note?: string }) => {
    const portalContainer = usePortalContainerRef();
    const { moveToTrash, dialog } = useMoveToTrash(note);
    keyRef.current = () => void moveToTrash([photoId]);
    return (
        <>
            <TooltipIconButton
                tooltip="Move to the Trash (Ctrl+D)"
                tooltipPortal={portalContainer}
                sx={{ color: "error.main" }}
                onClick={() => void moveToTrash([photoId])}
            >
                <DeleteOutlineIcon />
            </TooltipIconButton>
            {dialog}
        </>
    );
};

/**
 * The open photo lives in the URL as `?photo=<id>`: opening adds a history entry, moving to another photo replaces it,
 * so Back closes the viewer and the grid underneath keeps its place.
 */
const useViewerRoute = (photoId: number | undefined, onClose: () => void) => {
    const [params, setParams] = useSearchParams();
    const pushed = useRef(false);
    const leaving = useRef(false); // going to another page on purpose: the history entry is not ours to undo
    const seen = useRef(false); // the parameter has been in the URL at least once
    const paramRef = useRef<string | null>(null);
    paramRef.current = params.get("photo");
    // setParams changes with every location; the effect below must run for a new photo only, not for each navigation.
    const setParamsRef = useRef(setParams);
    setParamsRef.current = setParams;
    const hasParam = params.has("photo");
    if (hasParam) seen.current = true;

    useEffect(() => {
        if (photoId === undefined || paramRef.current === String(photoId)) return;
        // The parameter was there and is gone: Back was pressed, the viewer is closing. Do not put it back.
        if (seen.current && paramRef.current === null) return;
        setParamsRef.current(
            (p) => {
                p.set("photo", String(photoId));
                return p;
            },
            // A viewer that opened from a URL that already had the photo (reload, Back to the page) has no entry of its own to replace: it must not add one.
            { replace: pushed.current || paramRef.current !== null }
        );
        if (paramRef.current === null) pushed.current = true;
    }, [photoId]);

    // Back (or the browser's own back) took the parameter away: close.
    useEffect(() => {
        if (!hasParam && seen.current) onClose();
    }, [hasParam, onClose]);

    // Closed in another way (the photo list ran empty): do not leave the parameter behind.
    useEffect(
        () => () => {
            if (!leaving.current && pushed.current && paramRef.current !== null) window.history.back();
        },
        []
    );

    const close = useCallback(() => {
        if (pushed.current && paramRef.current !== null) window.history.back();
        else {
            // Opened from the URL, so Back would leave the page: take the photo out of the URL, or the grid opens the viewer again at once.
            if (paramRef.current !== null)
                setParamsRef.current(
                    (p) => {
                        p.delete("photo");
                        p.delete("info");
                        return p;
                    },
                    { replace: true }
                );
            onClose();
        }
    }, [onClose]);
    const leave = useCallback(() => {
        leaving.current = true;
    }, []);
    return { close, leave };
};

const ViewerFrame = ({
    photo: shown,
    next,
    previous,
    onNext,
    onPrevious,
    onClose,
    inTrash,
    onSlideshow,
    tools,
    counter,
}: {
    /** "3 / 105": where this photo is in the list being stepped through (not for the timeline, which goes by day). */
    counter?: { index: number; total: number; title?: string };
    tools?: ViewerTools;
    photo?: ViewerPhoto;
    next?: ViewerPhoto;
    previous?: ViewerPhoto;
    onNext?: () => void;
    onPrevious?: () => void;
    onClose: () => void;
    /** A photo in the Trash: no favorite, album or delete. */
    inTrash?: boolean;
    /** Starts a slideshow at this photo (menu entry "Slideshow from here"). */
    onSlideshow?: () => void;
}) => {
    const portalContainer = usePortalContainerRef();
    // A card (a picture drawn for a Flashback) is shown like a photo but is not one: `photo` is what the photo features work on, and is
    // undefined for a card, so none of them show. The page's tools (`tools`) still do.
    const isCard = !!shown?.cardUrl;
    const photo = isCard ? undefined : shown;
    // The open panel is in the URL (`?info=1`) so it comes back with the photo, also after a visit to a tag page.
    const [viewerParams, setViewerParams] = useSearchParams();
    const showInfo = viewerParams.has("info");
    const setShowInfo = (open: boolean | ((was: boolean) => boolean)) => {
        const value = typeof open === "function" ? open(showInfo) : open;
        setViewerParams(
            (p) => {
                if (value) p.set("info", "1");
                else p.delete("info");
                return p;
            },
            { replace: true }
        );
    };
    const [showHelp, setShowHelp] = useState(false);
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
    const [chrome, setChrome] = useState(true);
    const stageRef = useRef<PhotoStageHandle>(null);
    // Keys and arrow buttons slide like a swipe does.
    const goNext = useCallback(() => stageRef.current?.slide(1), []);
    const goPrevious = useCallback(() => stageRef.current?.slide(-1), []);
    const { close, leave } = useViewerRoute(photo?.id, onClose);
    const rotate = useRotate();
    const addToFlashback = useAddToFlashback();
    const navigate = useNavigate();
    const { data: info } = useGetPhotoInfoQuery(photo?.id ?? 0, { skip: !photo });
    // Red-eye mode: a tap on the photo fixes the eye there. `redEyeNote` is what the bar says instead of the hint, after a miss.
    const { fix: fixRedEye, undoLast: undoRedEye, removeAll: removeRedEyes } = useRedEye();
    const [redEyeMode, setRedEyeMode] = useState(false);
    const [redEyeNote, setRedEyeNote] = useState<string | null>(null);
    // Every start of the mode, and every photo, begins at normal.
    const [redEyeStrength, setRedEyeStrength] = useState<RedEyeStrength>(0);
    const [redEyeSize, setRedEyeSize] = useState(0);
    const redEyeBusy = useRef(false);
    const redEyeModeRef = useRef(false);
    redEyeModeRef.current = redEyeMode;
    useEffect(() => {
        setRedEyeMode(false);
        setRedEyeNote(null);
        setRedEyeStrength(0);
        setRedEyeSize(0);
    }, [photo?.id]);
    const startRedEye = (on: boolean) => {
        setRedEyeNote(null);
        setRedEyeStrength(0);
        setRedEyeSize(0);
        setRedEyeMode(on);
        if (on) setAdjustMode(false);
    };
    const redEyeUndo = () => {
        if (!photo || redEyeBusy.current || !info?.redEyeCount) return;
        redEyeBusy.current = true;
        setRedEyeNote(null);
        void undoRedEye(photo.id)
            .catch(() => setRedEyeNote("Could not take it back."))
            .finally(() => (redEyeBusy.current = false));
    };
    const redEyeUndoRef = useRef(redEyeUndo);
    redEyeUndoRef.current = redEyeUndo;
    const pickRedEye = (x: number, y: number) => {
        if (!photo || redEyeBusy.current) return;
        redEyeBusy.current = true;
        setRedEyeNote(null);
        void fixRedEye(photo.id, x, y, redEyeStrength, RED_EYE_SIZES[redEyeSize])
            .then(setRedEyeNote)
            .finally(() => (redEyeBusy.current = false));
    };

    // The bars fade after a few seconds without a move or tap; they stay while a menu is open. A tap on the photo toggles them.
    const [activity, setActivity] = useState(0);
    const [pickerOpen, setPickerOpen] = useState(false);
    const chromeBeforeTouch = useRef(true);
    const hold = !!menuAnchor || pickerOpen || showInfo || !!tools?.locked;
    const toolsRef = useRef(tools);
    toolsRef.current = tools;
    const menuOpenRef = useRef(false);
    menuOpenRef.current = !!menuAnchor || pickerOpen;
    // A tool mode shows the whole photo, unzoomed.
    const toolsLocked = !!tools?.locked;
    useEffect(() => {
        if (toolsLocked) stageRef.current?.zoomReset("fit");
    }, [toolsLocked]);
    useEffect(() => {
        setChrome(true);
        if (hold) return;
        const timer = window.setTimeout(() => setChrome(false), CHROME_HIDE_MS);
        return () => window.clearTimeout(timer);
    }, [activity, hold, photo?.id]);

    // The key handler below is set up once; this keeps it calling the latest toggle.
    const toggleInfoRef = useRef(() => undefined as void);
    toggleInfoRef.current = () => setShowInfo((v) => !v);
    // The buttons that open a picker or toggle something hand their action to these, for the keys.
    const favoriteKey = useRef<() => void>();
    const tagKey = useRef<() => void>();
    const albumKey = useRef<() => void>();
    const deleteKey = useRef<() => void>();
    // Adjust mode: the sliders panel. `adjustPreview` is the throwaway image of the sliders while they differ from what is saved.
    const [adjustMode, setAdjustMode] = useState(false);
    const [adjustPreview, setAdjustPreview] = useState<string | undefined>();
    // With a mouse the panel just covers the foot of the photo; on a touch screen the photo moves up above it.
    const hasMouse = useMediaQuery("(hover: hover) and (pointer: fine)");
    const adjustModeRef = useRef(false);
    adjustModeRef.current = adjustMode;
    useEffect(() => {
        setAdjustMode(false);
    }, [photo?.id]);
    useEffect(() => {
        if (!adjustMode) setAdjustPreview(undefined);
    }, [adjustMode]);
    // After a save the throwaway image gives way to the real one (full quality, zoomable), under the image version the save answered:
    // the timeline may not have reloaded yet. It is dropped when the photo's own version catches up, or changes to one no save here gave
    // (a turn); the reload after an earlier save (an older version of ours) does not drop the newer one.
    const [adjustVersion, setAdjustVersion] = useState<string | undefined>();
    const savedVersions = useRef(new Set<string>());
    useEffect(() => {
        savedVersions.current.clear();
        setAdjustVersion(undefined);
    }, [photo?.id]);
    useEffect(() => {
        if (photo && (photo.sha256 === adjustVersion || !savedVersions.current.has(photo.sha256))) setAdjustVersion(undefined);
        // Only a change of the photo's version decides it, not a new save.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [photo?.sha256]);
    const onAdjustSaved = (version: string | undefined) => {
        if (version) {
            savedVersions.current.add(version);
            setAdjustVersion(version);
        }
        setAdjustPreview(undefined);
    };
    const stagePhoto = photo && adjustVersion ? { ...photo, sha256: adjustVersion } : shown;
    const startAdjust = (on: boolean) => {
        if (on) setRedEyeMode(false);
        setAdjustMode(on);
    };
    // Letter keys, never with Ctrl, Cmd or Alt (Ctrl+R is the browser's reload) and not while a menu is open. The edit keys are off in the Trash.
    const hotkeyRef = useRef((e: KeyboardEvent) => undefined as void);
    hotkeyRef.current = (e) => {
        // Ctrl+D (Cmd+D) moves the photo to the Trash, with the usual question and Undo. The browser would bookmark the page.
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "d") {
            e.preventDefault();
            if (photo && !inTrash && !menuAnchor && !pickerOpen) deleteKey.current?.();
            return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey || menuAnchor || pickerOpen) return;
        const key = e.key.toLowerCase();
        if (key === "?" || key === "h") return setShowHelp(true);
        if (!photo) return;
        if (key === "o") return void window.open(apiUrl(`photos/${photo.id}/original`), "_blank");
        if (inTrash) return;
        if (key === "f") favoriteKey.current?.();
        else if (key === "t") tagKey.current?.();
        else if (key === "a") albumKey.current?.();
        else if (key === ",") void rotate([photo.id], -90);
        else if (key === ".") void rotate([photo.id], 90);
        else if (key === "l") {
            leave();
            navigate(`/?locate=${photo.id}`);
        } else if (key === "s") onSlideshow?.();
        else if (key === "m") void addToFlashback([photo.id]);
        else if (key === "r") startRedEye(!redEyeMode);
        else if (key === "e") startAdjust(!adjustMode);
    };

    const closeRef = useRef(close);
    closeRef.current = close;

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            // Esc is taken here, not by the dialog: the dialog only hears it while the focus is inside it, and the focus can be elsewhere
            // (after a click on the page behind, or when the element that had it is gone). A menu or popup that uses Esc stops it first.
            if (e.key === "Escape") {
                // Red-eye mode first: Esc leaves it, the next one closes the viewer.
                if (redEyeModeRef.current) setRedEyeMode(false);
                else if (adjustModeRef.current) setAdjustMode(false);
                else if (toolsRef.current?.onEscape?.()) return;
                else if (!e.defaultPrevented) closeRef.current();
                return;
            }
            // Arrow keys move the cursor while the caption is being typed.
            if (e.composedPath().some((t) => t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA"))) return;
            if (!menuOpenRef.current && toolsRef.current?.onKeyDown?.(e)) {
                e.preventDefault();
                return;
            }
            const stage = stageRef.current;
            const step = 80;
            // While zoomed the arrows move the photo; at fit size they change photo.
            if (e.key === "ArrowRight") stage?.pan(-step, 0) || goNext();
            else if (e.key === "ArrowLeft") stage?.pan(step, 0) || goPrevious();
            else if (e.key === "ArrowUp") stage?.pan(0, step);
            else if (e.key === "ArrowDown") stage?.pan(0, -step);
            else if (e.key === "+" || e.key === "=") stage?.zoomBy(1.5);
            else if (e.key === "-") stage?.zoomBy(1 / 1.5);
            else if (e.key === "0") stage?.zoomReset("fit");
            else if (e.key === "1") stage?.zoomReset("actual");
            else if (e.key === "i" || e.key === "I") toggleInfoRef.current();
            else if ((e.key === "z" || e.key === "Z") && (e.ctrlKey || e.metaKey) && redEyeModeRef.current) {
                e.preventDefault();
                redEyeUndoRef.current();
            } else hotkeyRef.current(e);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [goNext, goPrevious]);

    const fade = { opacity: chrome ? 1 : 0, pointerEvents: chrome ? "auto" : "none", transition: "opacity 0.25s" } as const;

    return (
        <Dialog
            fullScreen
            open
            disableEnforceFocus
            disableEscapeKeyDown
            container={portalContainer.current}
            onClose={close}
            PaperProps={{ sx: { bgcolor: "common.black" } }}
        >
            <Box
                sx={{
                    position: "relative",
                    width: "100%",
                    height: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                }}
                onPointerMove={() => setActivity((a) => a + 1)}
            >
                <PhotoStage
                    ref={stageRef}
                    photo={stagePhoto}
                    next={next}
                    previous={previous}
                    onNext={onNext}
                    onPrevious={onPrevious}
                    // Showing the bars goes through the activity count, so the hide timer starts over.
                    // A finger down counts as activity and shows the bars, so the tap goes by how they were before it.
                    onPick={redEyeMode ? pickRedEye : undefined}
                    previewOverride={adjustMode ? adjustPreview : tools?.previewOverride}
                    bottomInset={adjustMode && !hasMouse ? ADJUST_PANEL_HEIGHT : (tools?.bottomInset ?? 0)}
                    overlay={tools?.overlay}
                    locked={tools?.locked}
                    onTap={() => (chromeBeforeTouch.current ? setChrome(false) : setActivity((a) => a + 1))}
                    onActivity={() => {
                        chromeBeforeTouch.current = chrome;
                        setActivity((a) => a + 1);
                    }}
                />
                {counter && (
                    <Typography
                        variant="caption"
                        aria-hidden
                        sx={{
                            display: { xs: "block", sm: "none" },
                            position: "absolute",
                            top: 52,
                            left: "50%",
                            transform: "translateX(-50%)",
                            px: 1,
                            borderRadius: 3,
                            color: "common.white",
                            bgcolor: "rgba(0,0,0,0.45)",
                            whiteSpace: "nowrap",
                            ...fade,
                            pointerEvents: "none",
                        }}
                    >
                        {counter.index + 1} / {counter.total}
                        {tools?.status && shown && !inTrash ? ` · ${tools.status}` : ""}
                    </Typography>
                )}
                <Box
                    sx={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        display: "flex",
                        alignItems: "center",
                        p: 1,
                        background: "linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0))",
                        ...fade,
                    }}
                >
                    <TooltipIconButton tooltip="Back" tooltipPortal={portalContainer} sx={{ color: "common.white" }} onClick={close}>
                        <ArrowBackIcon />
                    </TooltipIconButton>
                    {counter && (
                        <Typography
                            variant="body2"
                            aria-label={`Photo ${counter.index + 1} of ${counter.total}`}
                            // On a phone the bar has no room: the pill under it shows the number instead.
                            sx={{ ml: 1, color: "common.white", opacity: 0.75, whiteSpace: "nowrap", display: { xs: "none", sm: "block" } }}
                        >
                            {counter.index + 1} / {counter.total}
                        </Typography>
                    )}
                    {counter?.title && (
                        // Only where there is room (the buttons need about 400 px): the name of the album, tag or Flashback.
                        <Typography
                            variant="body2"
                            noWrap
                            sx={{ ml: 1, minWidth: 0, color: "common.white", opacity: 0.55, display: { xs: "none", md: "block" } }}
                        >
                            {counter.title}
                        </Typography>
                    )}
                    <Box sx={{ flex: 1 }} />
                    {shown && !inTrash && tools?.buttons}
                    {photo && !inTrash && <FavoriteButton photoId={photo.id} keyRef={favoriteKey} />}
                    {photo && !inTrash && <TagButton photoId={photo.id} onHold={setPickerOpen} keyRef={tagKey} />}
                    {photo && !inTrash && <AlbumButton photoId={photo.id} onHold={setPickerOpen} keyRef={albumKey} />}
                    {photo && !inTrash && <DeleteButton photoId={photo.id} keyRef={deleteKey} note={tools?.trashNote} />}
                    {!isCard && (
                        <TooltipIconButton
                            tooltip={showInfo ? "Hide information (i)" : "Information (i)"}
                            tooltipPortal={portalContainer}
                            sx={{ color: "common.white" }}
                            onClick={() => setShowInfo((v) => !v)}
                        >
                            <InfoOutlinedIcon color={showInfo ? "primary" : "inherit"} />
                        </TooltipIconButton>
                    )}
                    <TooltipIconButton
                        tooltip="More"
                        tooltipPortal={portalContainer}
                        sx={{ color: "common.white" }}
                        onClick={(e) => setMenuAnchor(e.currentTarget)}
                    >
                        <MoreVertIcon />
                    </TooltipIconButton>
                    <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)} container={portalContainer.current}>
                        {photo && !inTrash && [
                            <MenuItem
                                key="left"
                                onClick={() => {
                                    setMenuAnchor(null);
                                    void rotate([photo.id], -90);
                                }}
                            >
                                Rotate left (,)
                            </MenuItem>,
                            <MenuItem
                                key="right"
                                onClick={() => {
                                    setMenuAnchor(null);
                                    void rotate([photo.id], 90);
                                }}
                            >
                                Rotate right (.)
                            </MenuItem>,
                        ]}
                        {photo && !inTrash && (
                            <MenuItem
                                onClick={() => {
                                    setMenuAnchor(null);
                                    startRedEye(true);
                                }}
                            >
                                Fix red eye (R)
                            </MenuItem>
                        )}
                        {photo && !inTrash && (
                            <MenuItem
                                onClick={() => {
                                    setMenuAnchor(null);
                                    startAdjust(true);
                                }}
                            >
                                Adjust (E)
                            </MenuItem>
                        )}
                        {photo && !inTrash && (
                            <MenuItem
                                onClick={() => {
                                    setMenuAnchor(null);
                                    void addToFlashback([photo.id]);
                                }}
                            >
                                Add to {FLASHBACK_LABEL} (M)
                            </MenuItem>
                        )}
                        {photo && !inTrash && !!info?.redEyeCount && (
                            <MenuItem
                                onClick={() => {
                                    setMenuAnchor(null);
                                    void removeRedEyes(photo.id);
                                }}
                            >
                                Remove red-eye fixes
                            </MenuItem>
                        )}
                        {photo && !inTrash && (
                            <MenuItem
                                onClick={() => {
                                    setMenuAnchor(null);
                                    leave();
                                    navigate(`/?locate=${photo.id}`);
                                }}
                            >
                                Show in timeline (L)
                            </MenuItem>
                        )}
                        {photo && !inTrash && onSlideshow && (
                            <MenuItem
                                onClick={() => {
                                    setMenuAnchor(null);
                                    onSlideshow();
                                }}
                            >
                                Slideshow from here (S)
                            </MenuItem>
                        )}
                        {photo && (
                            <MenuItem
                                component="a"
                                href={apiUrl(`photos/${photo.id}/original`)}
                                target="_blank"
                                onClick={() => setMenuAnchor(null)}
                            >
                                Open the original (O)
                            </MenuItem>
                        )}
                        <MenuItem
                            onClick={() => {
                                setShowHelp(true);
                                setMenuAnchor(null);
                            }}
                        >
                            How to use (H)
                        </MenuItem>
                    </Menu>
                </Box>
                {(
                    [
                        { side: "left", label: "Previous", go: onPrevious && goPrevious, icon: <ChevronLeftIcon fontSize="large" /> },
                        { side: "right", label: "Next", go: onNext && goNext, icon: <ChevronRightIcon fontSize="large" /> },
                    ] as const
                ).map(
                    ({ side, label, go, icon }) =>
                        go && (
                            // The tooltip wraps the button in a span, so the position goes on this box and the tooltip points at the button.
                            <Box
                                key={side}
                                sx={{
                                    position: "absolute",
                                    [side]: 8,
                                    display: { xs: "none", sm: "block" },
                                    "@media (hover: hover) and (pointer: fine)": { display: "block" },
                                    ...fade,
                                }}
                            >
                                <TooltipIconButton
                                    tooltip={label}
                                    tooltipPortal={portalContainer}
                                    sx={{ color: "common.white" }}
                                    onClick={go}
                                >
                                    {icon}
                                </TooltipIconButton>
                            </Box>
                        )
                )}
                {redEyeMode && (
                    <Box
                        sx={{
                            position: "absolute",
                            bottom: 24,
                            // Centred with auto margins: with left: 50% the bar could only be as wide as half the screen and wrapped on a desktop too.
                            left: 0,
                            right: 0,
                            mx: "auto",
                            width: "fit-content",
                            maxWidth: "92%",
                            flexWrap: "wrap",
                            justifyContent: "center",
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5,
                            px: 2,
                            py: 1,
                            borderRadius: 2,
                            bgcolor: "rgba(0,0,0,0.75)",
                            color: redEyeNote ? "warning.light" : "common.white",
                        }}
                    >
                        <Typography variant="body2">
                            {redEyeNote ?? `Tap a red eye. Zoom in first for a better hit.${info?.redEyeCount ? ` (${info.redEyeCount} fixed)` : ""}`}
                        </Typography>
                        {/* How strongly the next tap fixes: a stronger fix takes pinker pixels and a bigger margin. */}
                        <Box sx={{ display: "flex", alignItems: "center" }}>
                            <TooltipIconButton
                                tooltip="Gentler"
                                tooltipPortal={portalContainer}
                                size="small"
                                sx={{ color: "common.white" }}
                                disabled={redEyeStrength <= -2}
                                onClick={() => setRedEyeStrength((s) => Math.max(-2, s - 1) as RedEyeStrength)}
                            >
                                <RemoveIcon fontSize="small" />
                            </TooltipIconButton>
                            <Typography variant="body2" sx={{ minWidth: 130, textAlign: "center" }}>
                                Strength: {RED_EYE_STRENGTH_NAMES[redEyeStrength + 2]}
                            </Typography>
                            <TooltipIconButton
                                tooltip="Stronger"
                                tooltipPortal={portalContainer}
                                size="small"
                                sx={{ color: "common.white" }}
                                disabled={redEyeStrength >= 2}
                                onClick={() => setRedEyeStrength((s) => Math.min(2, s + 1) as RedEyeStrength)}
                            >
                                <AddIcon fontSize="small" />
                            </TooltipIconButton>
                        </Box>
                        {/* The size of the circle: only with a mouse, where the pointer shows where it lands; on a touch screen it is always Auto. */}
                        <Box sx={{ display: "none", "@media (hover: hover) and (pointer: fine)": { display: "flex" }, alignItems: "center" }}>
                            <TooltipIconButton
                                tooltip="Smaller circle"
                                tooltipPortal={portalContainer}
                                size="small"
                                sx={{ color: "common.white" }}
                                disabled={redEyeSize <= 0}
                                onClick={() => setRedEyeSize((s) => Math.max(0, s - 1))}
                            >
                                <RemoveIcon fontSize="small" />
                            </TooltipIconButton>
                            <Typography variant="body2" sx={{ minWidth: 110, textAlign: "center" }}>
                                Size: {RED_EYE_SIZE_NAMES[redEyeSize]}
                            </Typography>
                            <TooltipIconButton
                                tooltip="Bigger circle (Auto finds the red itself; a size darkens everything warm in a circle of that size, for a pupil that is not clearly red)"
                                tooltipPortal={portalContainer}
                                size="small"
                                sx={{ color: "common.white" }}
                                disabled={redEyeSize >= RED_EYE_SIZES.length - 1}
                                onClick={() => setRedEyeSize((s) => Math.min(RED_EYE_SIZES.length - 1, s + 1))}
                            >
                                <AddIcon fontSize="small" />
                            </TooltipIconButton>
                        </Box>
                        <Button size="small" disabled={!info?.redEyeCount} onClick={redEyeUndo}>
                            Undo
                        </Button>
                        <Button size="small" onClick={() => setRedEyeMode(false)}>
                            Done (R)
                        </Button>
                    </Box>
                )}
                {shown && !inTrash && tools?.bar}
                {photo && adjustMode && (
                    <AdjustPanel key={photo.id} photoId={photo.id} saved={info?.adjust ?? null} onPreview={setAdjustPreview} onSaved={onAdjustSaved} onDone={() => setAdjustMode(false)} />
                )}
                {photo && showInfo && (
                    <InfoPanel
                        photoId={photo.id}
                        readOnly={inTrash}
                        onClose={() => setShowInfo(false)}
                        onOpenTag={(tagId) => {
                            leave();
                            navigate(`/tags/${tagId}`);
                        }}
                        onOpenAlbum={(albumId) => {
                            leave();
                            navigate(`/albums/${albumId}`);
                        }}
                    />
                )}
            </Box>
            {showHelp && <ViewerHelp onClose={() => setShowHelp(false)} more={tools?.help} />}
        </Dialog>
    );
};
