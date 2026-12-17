import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import DownloadIcon from "@mui/icons-material/Download";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import FavoriteIcon from "@mui/icons-material/Favorite";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import PhotoAlbumOutlinedIcon from "@mui/icons-material/PhotoAlbumOutlined";
import { Autocomplete, Box, Chip, Dialog, IconButton, Menu, MenuItem, TextField, Typography } from "@mui/material";
import { TimelineDay, TimelinePhoto } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect, useRef, useState } from "react";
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
                    <IconButton
                        sx={{ color: "common.white" }}
                        aria-label="Edit the caption"
                        onClick={() => {
                            setText(data.caption ?? "");
                            setEditing(true);
                        }}
                    >
                        <EditOutlinedIcon />
                    </IconButton>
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
            <IconButton sx={{ color: "common.white" }} disabled={!data} onClick={(e) => setAnchor(e.currentTarget)} aria-label="Albums">
                <PhotoAlbumOutlinedIcon />
            </IconButton>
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
    const { data } = useGetPhotoInfoQuery(photoId);
    const [setFavorite] = useSetFavoriteMutation();
    return (
        <IconButton
            sx={{ color: "common.white" }}
            disabled={!data}
            onClick={() => void setFavorite({ id: photoId, favorite: !data?.favorite })}
            aria-label="Favorite"
        >
            {data?.favorite ? <FavoriteIcon color="error" /> : <FavoriteBorderIcon />}
        </IconButton>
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
}: {
    photos: TimelinePhoto[];
    index: number;
    onChange: (index: number) => void;
    onClose: () => void;
}) => (
    <ViewerFrame
        photo={photos[index]}
        next={photos[index + 1]}
        previous={photos[index - 1]}
        onNext={index + 1 < photos.length ? () => onChange(index + 1) : undefined}
        onPrevious={index > 0 ? () => onChange(index - 1) : undefined}
        onClose={onClose}
    />
);

const ViewerFrame = ({
    photo,
    next,
    previous,
    onNext,
    onPrevious,
    onClose,
}: {
    photo?: TimelinePhoto;
    next?: TimelinePhoto;
    previous?: TimelinePhoto;
    onNext?: () => void;
    onPrevious?: () => void;
    onClose: () => void;
}) => {
    const portalContainer = usePortalContainerRef();
    const [showInfo, setShowInfo] = useState(false);
    const touchStartX = useRef<number | null>(null);
    const goNext = useCallback(() => onNext?.(), [onNext]);
    const goPrevious = useCallback(() => onPrevious?.(), [onPrevious]);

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

    return (
        <Dialog
            fullScreen
            open
            disableEnforceFocus
            container={portalContainer.current}
            onClose={onClose}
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
                onTouchStart={(e) => (touchStartX.current = e.touches[0].clientX)}
                onTouchEnd={(e) => {
                    if (touchStartX.current === null) return;
                    const dx = e.changedTouches[0].clientX - touchStartX.current;
                    touchStartX.current = null;
                    if (dx <= -SWIPE_PX) goNext();
                    else if (dx >= SWIPE_PX) goPrevious();
                }}
            >
                {photo && (
                    <img
                        key={photo.id}
                        src={previewUrl(photo)}
                        alt=""
                        style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                    />
                )}
                <Box sx={{ position: "absolute", top: 0, right: 0, display: "flex", p: 1 }}>
                    {photo && <FavoriteButton photoId={photo.id} />}
                    {photo && <AlbumButton photoId={photo.id} />}
                    {photo && (
                        <IconButton
                            sx={{ color: "common.white" }}
                            component="a"
                            href={apiUrl(`photos/${photo.id}/original`)}
                            target="_blank"
                            aria-label="Open the original"
                        >
                            <DownloadIcon />
                        </IconButton>
                    )}
                    <IconButton sx={{ color: "common.white" }} onClick={() => setShowInfo((v) => !v)} aria-label="Information">
                        <InfoOutlinedIcon />
                    </IconButton>
                    <IconButton sx={{ color: "common.white" }} onClick={onClose} aria-label="Close">
                        <CloseIcon />
                    </IconButton>
                </Box>
                {onPrevious && (
                    <IconButton
                        sx={{ position: "absolute", left: 8, color: "common.white", display: { xs: "none", sm: "inline-flex" } }}
                        onClick={goPrevious}
                        aria-label="Previous"
                    >
                        <ChevronLeftIcon fontSize="large" />
                    </IconButton>
                )}
                {onNext && (
                    <IconButton
                        sx={{ position: "absolute", right: 8, color: "common.white", display: { xs: "none", sm: "inline-flex" } }}
                        onClick={goNext}
                        aria-label="Next"
                    >
                        <ChevronRightIcon fontSize="large" />
                    </IconButton>
                )}
                {photo && (
                    <Box sx={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
                        {showInfo && <InfoPanel photoId={photo.id} />}
                        <CaptionBar photoId={photo.id} />
                        <TagBar photoId={photo.id} />
                    </Box>
                )}
            </Box>
        </Dialog>
    );
};
