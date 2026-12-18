import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import FavoriteIcon from "@mui/icons-material/Favorite";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import PhotoAlbumOutlinedIcon from "@mui/icons-material/PhotoAlbumOutlined";
import { Autocomplete, Box, Chip, Dialog, Menu, MenuItem, TextField, Typography } from "@mui/material";
import { TimelineDay, TimelinePhoto } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useUndo } from "../../common/UndoProvider";
import { apiUrl } from "../../api/pic-urls";
import {
    useAddAlbumPhotosMutation,
    useAddTagMutation,
    useCreateAlbumMutation,
    useGetAlbumsQuery,
    useRemoveAlbumPhotoMutation,
    useGetPhotoInfoQuery,
    useGetTimelineDayQuery,
    useGetTagsQuery,
    useRemoveTagMutation,
    useRestorePhotosMutation,
    useTrashPhotosMutation,
    useSetCaptionMutation,
    useSetFavoriteMutation,
} from "../timeline/timeline.api";

export type ViewerPosition = { date: string; index: number };

type Props = {
    position: ViewerPosition;
    /** Every day of the timeline, newest first (the order of the grid). */
    days: TimelineDay[];
    onChange: (position: ViewerPosition) => void;
    onClose: () => void;
};

const SWIPE_PX = 50;

const previewUrl = (photo: TimelinePhoto) => apiUrl(`photos/${photo.id}/image/preview?v=${photo.sha256}`);

const formatSize = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.round(bytes / 1024)} kB`);

const InfoPanel = ({ photoId }: { photoId: number }) => {
    const { data } = useGetPhotoInfoQuery(photoId);
    if (!data) return null;
    const rows: [string, string][] = [
        [
            "Taken",
            `${new Date(data.takenAt).toLocaleString()}${data.takenAtSource === "mtime" ? " (guessed)" : data.takenAtSource === "manual" ? " (set by hand)" : ""}`,
        ],
        ["Camera", data.cameraModel ?? "-"],
        ["Size", data.width && data.height ? `${data.width} × ${data.height}` : "-"],
        ["File", `${formatSize(data.size)}, ${data.mimeType}`],
        ["Path", data.relPath],
    ];
    return (
        <Box sx={{ p: 2, bgcolor: "rgba(0,0,0,0.7)", color: "common.white" }}>
            {rows.map(([label, value]) => (
                <Typography key={label} variant="body2" sx={{ wordBreak: "break-all" }}>
                    <b>{label}:</b> {value}
                </Typography>
            ))}
        </Box>
    );
};

/** The caption under the photo; the pencil lets anyone change it. Saved when the field loses focus or Enter is pressed. */
const CaptionBar = ({ photoId }: { photoId: number }) => {
    const portalContainer = usePortalContainerRef();
    const { data } = useGetPhotoInfoQuery(photoId);
    const [setCaption] = useSetCaptionMutation();
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState("");
    if (!data) return null;
    const save = () => {
        setEditing(false);
        if (text.trim() !== (data.caption ?? "")) void setCaption({ id: photoId, caption: text });
    };
    return (
        <Box sx={{ display: "flex", alignItems: "center", px: 2, py: 0.5, bgcolor: "rgba(0,0,0,0.7)", color: "common.white" }}>
            {editing ? (
                <TextField
                    autoFocus
                    fullWidth
                    multiline
                    size="small"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={save}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            save();
                        } else if (e.key === "Escape") {
                            e.stopPropagation();
                            setEditing(false);
                        }
                    }}
                    slotProps={{ input: { sx: { color: "common.white" } } }}
                />
            ) : (
                <>
                    <Typography variant="body1" sx={{ flex: 1, opacity: data.caption ? 1 : 0.5, whiteSpace: "pre-wrap" }}>
                        {data.caption ?? "No caption"}
                    </Typography>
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
                </>
            )}
        </Box>
    );
};

/** The tags on the photo as chips (the x removes), and a field that adds one: pick a known tag or type a new name and press Enter. */
const TagBar = ({ photoId }: { photoId: number }) => {
    const { data } = useGetPhotoInfoQuery(photoId);
    const { data: allTags } = useGetTagsQuery();
    const [addTag] = useAddTagMutation();
    const [removeTag] = useRemoveTagMutation();
    const portalContainer = usePortalContainerRef();
    const [input, setInput] = useState("");
    if (!data) return null;
    const add = (name: string | null) => {
        const text = name?.trim();
        setInput("");
        if (text) void addTag({ id: photoId, name: text });
    };
    return (
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 0.5, px: 2, py: 0.5, bgcolor: "rgba(0,0,0,0.7)" }}>
            {data.tags.map((t) => (
                <Chip
                    key={t.id}
                    label={t.name}
                    size="small"
                    onDelete={() => void removeTag({ id: photoId, tagId: t.id })}
                    sx={{ color: "common.white" }}
                />
            ))}
            <Autocomplete
                freeSolo
                clearOnBlur
                size="small"
                sx={{ minWidth: 160, flex: 1 }}
                options={(allTags ?? []).map((t) => t.name).filter((n) => !data.tags.some((x) => x.name.toLowerCase() === n.toLowerCase()))}
                inputValue={input}
                onInputChange={(_e, value) => setInput(value)}
                value={null}
                onChange={(_e, value) => add(value)}
                slotProps={{ popper: { container: portalContainer.current } }}
                renderInput={(params) => <TextField {...params} placeholder="Add a tag" sx={{ input: { color: "common.white" } }} />}
            />
        </Box>
    );
};

/** Button with a menu of the albums: a tick shows where the photo is, a click adds or removes it. The last entry makes a new album with the photo in it. */
const AlbumButton = ({ photoId }: { photoId: number }) => {
    const { data } = useGetPhotoInfoQuery(photoId);
    const { data: albums } = useGetAlbumsQuery();
    const [addPhotos] = useAddAlbumPhotosMutation();
    const [removePhoto] = useRemoveAlbumPhotoMutation();
    const [createAlbum] = useCreateAlbumMutation();
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const inAlbum = (id: number) => !!data?.albums.some((a) => a.id === id);
    const create = async () => {
        setAnchor(null);
        const name = window.prompt("Name of the new album")?.trim();
        if (!name) return;
        const album = await createAlbum({ name }).unwrap();
        void addPhotos({ id: album.id, photoIds: [photoId] });
    };
    return (
        <>
            <TooltipIconButton
                tooltip="Add to an album"
                tooltipPortal={portalContainer}
                sx={{ color: "common.white" }}
                disabled={!data}
                onClick={(e) => setAnchor(e.currentTarget)}
            >
                <PhotoAlbumOutlinedIcon />
            </TooltipIconButton>
            <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} container={portalContainer.current}>
                {albums?.map((a) => (
                    <MenuItem
                        key={a.id}
                        selected={inAlbum(a.id)}
                        onClick={() => {
                            if (inAlbum(a.id)) void removePhoto({ id: a.id, photoId });
                            else void addPhotos({ id: a.id, photoIds: [photoId] });
                            setAnchor(null);
                        }}
                    >
                        {inAlbum(a.id) ? "✓ " : ""}
                        {a.name}
                    </MenuItem>
                ))}
                <MenuItem onClick={() => void create()}>New album…</MenuItem>
            </Menu>
        </>
    );
};

const FavoriteButton = ({ photoId }: { photoId: number }) => {
    const portalContainer = usePortalContainerRef();
    const { data } = useGetPhotoInfoQuery(photoId);
    const [setFavorite] = useSetFavoriteMutation();
    return (
        <TooltipIconButton
            tooltip="Favorite"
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

    return (
        <ViewerFrame
            photo={photo}
            next={next?.photo}
            previous={previous?.photo}
            onNext={next && (() => onChange(next.position))}
            onPrevious={previous && (() => onChange(previous.position))}
            onClose={onClose}
        />
    );
};

/** The same viewer over a flat list of photos (search, favorites, tags, album), in the order of the grid. */
export const ListPhotoViewer = ({
    photos,
    index,
    onChange,
    onClose,
    inTrash,
}: {
    photos: TimelinePhoto[];
    index: number;
    onChange: (index: number) => void;
    onClose: () => void;
    inTrash?: boolean;
}) => {
    // The photo shown left the list (moved to the Trash): the one after it takes its place, at the end the one before.
    useEffect(() => {
        if (index < photos.length) return;
        if (photos.length) onChange(photos.length - 1);
        else onClose();
    }, [index, photos.length, onChange, onClose]);
    return (
        <ViewerFrame
            inTrash={inTrash}
            photo={photos[index]}
            next={photos[index + 1]}
            previous={photos[index - 1]}
            onNext={index + 1 < photos.length ? () => onChange(index + 1) : undefined}
            onPrevious={index > 0 ? () => onChange(index - 1) : undefined}
            onClose={onClose}
        />
    );
};

const CHROME_HIDE_MS = 3500;
const TAP_PX = 10;

/** Delete: the photo goes to the Trash at once, Undo (same snackbar as the grids) brings it back. */
const DeleteButton = ({ photoId }: { photoId: number }) => {
    const portalContainer = usePortalContainerRef();
    const [trashPhotos] = useTrashPhotosMutation();
    const [restorePhotos] = useRestorePhotosMutation();
    const showUndo = useUndo();
    return (
        <TooltipIconButton
            tooltip="Move to the Trash"
            tooltipPortal={portalContainer}
            sx={{ color: "common.white" }}
            onClick={async () => {
                await trashPhotos({ photoIds: [photoId] }).unwrap();
                showUndo("Moved 1 to the Trash", () => restorePhotos({ photoIds: [photoId] }).unwrap());
            }}
        >
            <DeleteOutlineIcon />
        </TooltipIconButton>
    );
};

/**
 * The open photo lives in the URL as `?photo=<id>`: opening adds a history entry, moving to another photo replaces it,
 * so Back closes the viewer and the grid underneath keeps its place.
 */
const useViewerRoute = (photoId: number | undefined, onClose: () => void) => {
    const [params, setParams] = useSearchParams();
    const pushed = useRef(false);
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
            { replace: pushed.current }
        );
        pushed.current = true;
    }, [photoId]);

    // Back (or the browser's own back) took the parameter away: close.
    useEffect(() => {
        if (!hasParam && seen.current) onClose();
    }, [hasParam, onClose]);

    // Closed in another way (the photo list ran empty): do not leave the parameter behind.
    useEffect(
        () => () => {
            if (pushed.current && paramRef.current !== null) window.history.back();
        },
        []
    );

    return useCallback(() => {
        if (pushed.current && paramRef.current !== null) window.history.back();
        else onClose();
    }, [onClose]);
};

const ViewerFrame = ({
    photo,
    next,
    previous,
    onNext,
    onPrevious,
    onClose,
    inTrash,
}: {
    photo?: TimelinePhoto;
    next?: TimelinePhoto;
    previous?: TimelinePhoto;
    onNext?: () => void;
    onPrevious?: () => void;
    onClose: () => void;
    /** A photo in the Trash: no favorite, album or delete. */
    inTrash?: boolean;
}) => {
    const portalContainer = usePortalContainerRef();
    const [showInfo, setShowInfo] = useState(false);
    const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
    const [chrome, setChrome] = useState(true);
    const touchStart = useRef<{ x: number; y: number } | null>(null);
    const goNext = useCallback(() => onNext?.(), [onNext]);
    const goPrevious = useCallback(() => onPrevious?.(), [onPrevious]);
    const close = useViewerRoute(photo?.id, onClose);

    // The bars fade after a few seconds without a move or tap; they stay while a menu is open. A tap on the photo toggles them.
    const [activity, setActivity] = useState(0);
    useEffect(() => {
        setChrome(true);
        if (menuAnchor) return;
        const timer = window.setTimeout(() => setChrome(false), CHROME_HIDE_MS);
        return () => window.clearTimeout(timer);
    }, [activity, menuAnchor, photo?.id]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            // Arrow keys move the cursor while the caption is being typed.
            if (e.composedPath().some((t) => t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA"))) return;
            if (e.key === "ArrowRight") goNext();
            else if (e.key === "ArrowLeft") goPrevious();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [goNext, goPrevious]);

    // Warm the browser cache with the neighbours so the next step is instant.
    useEffect(() => {
        [next, previous].forEach((p) => {
            if (p) new Image().src = previewUrl(p);
        });
    }, [next, previous]);

    const fade = { opacity: chrome ? 1 : 0, pointerEvents: chrome ? "auto" : "none", transition: "opacity 0.25s" } as const;

    return (
        <Dialog
            fullScreen
            open
            disableEnforceFocus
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
                    touchAction: "pan-y",
                }}
                onMouseMove={() => setActivity((a) => a + 1)}
                onTouchStart={(e) => (touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
                onTouchEnd={(e) => {
                    if (!touchStart.current) return;
                    const dx = e.changedTouches[0].clientX - touchStart.current.x;
                    const dy = e.changedTouches[0].clientY - touchStart.current.y;
                    touchStart.current = null;
                    if (dx <= -SWIPE_PX) goNext();
                    else if (dx >= SWIPE_PX) goPrevious();
                    else if (Math.abs(dx) < TAP_PX && Math.abs(dy) < TAP_PX) {
                        // A tap on the photo itself (not on a button) shows or hides the bars.
                        if ((e.target as HTMLElement).tagName === "IMG") setChrome((c) => !c);
                    }
                }}
            >
                {photo && (
                    <img
                        key={photo.id}
                        src={previewUrl(photo)}
                        alt=""
                        style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                        onClick={() => setChrome((c) => !c)}
                    />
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
                    <Box sx={{ flex: 1 }} />
                    {photo && !inTrash && <FavoriteButton photoId={photo.id} />}
                    {photo && !inTrash && <AlbumButton photoId={photo.id} />}
                    {photo && !inTrash && <DeleteButton photoId={photo.id} />}
                    <TooltipIconButton
                        tooltip="More"
                        tooltipPortal={portalContainer}
                        sx={{ color: "common.white" }}
                        onClick={(e) => setMenuAnchor(e.currentTarget)}
                    >
                        <MoreVertIcon />
                    </TooltipIconButton>
                    <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={() => setMenuAnchor(null)} container={portalContainer.current}>
                        <MenuItem
                            onClick={() => {
                                setShowInfo((v) => !v);
                                setMenuAnchor(null);
                            }}
                        >
                            {showInfo ? "Hide information" : "Information"}
                        </MenuItem>
                        {photo && (
                            <MenuItem
                                component="a"
                                href={apiUrl(`photos/${photo.id}/original`)}
                                target="_blank"
                                onClick={() => setMenuAnchor(null)}
                            >
                                Open the original
                            </MenuItem>
                        )}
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
                {photo && (
                    <Box sx={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
                        {showInfo && <InfoPanel photoId={photo.id} />}
                        {!inTrash && <CaptionBar photoId={photo.id} />}
                        {!inTrash && <TagBar photoId={photo.id} />}
                    </Box>
                )}
            </Box>
        </Dialog>
    );
};
