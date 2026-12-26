import AddIcon from "@mui/icons-material/Add";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import {
    Alert,
    Box,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    List,
    ListItem,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    MenuItem,
    TextField,
    Typography,
} from "@mui/material";
import { FlashbackMusicTrack, FlashbackSong } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useState } from "react";
import { useGetMusicSourcesQuery, useSearchMusicQuery } from "./flashback.api";
import { errorCodeOf, formatDuration } from "./flashback.util";
import { SongPreviewBar } from "./SongPreviewBar";
import { useSongPreview } from "./useSongPreview";

const MIN_CHARS = 2;
const DEBOUNCE_MS = 400;

const toSong = (t: FlashbackMusicTrack): FlashbackSong => ({
    source: t.source,
    id: t.id,
    title: t.title,
    artist: t.artist,
    durationSec: t.durationSec,
    gainDb: t.gainDb,
});

/** Search for songs and add them to the project; stays open so several can be added. The source choice shows only when there is more than one. */
export const MusicPickerDialog = ({
    added,
    onAdd,
    onClose,
}: {
    added: FlashbackSong[];
    onAdd: (song: FlashbackSong) => void;
    onClose: () => void;
}) => {
    const portalContainer = usePortalContainerRef();
    const { data: sources } = useGetMusicSourcesQuery();
    const [chosen, setChosen] = useState<string>();
    const source = chosen ?? sources?.[0]?.id;
    const [text, setText] = useState("");
    const [q, setQ] = useState("");
    useEffect(() => {
        const t = setTimeout(() => setQ(text.trim()), DEBOUNCE_MS);
        return () => clearTimeout(t);
    }, [text]);
    const search = useSearchMusicQuery({ source: source ?? "", q }, { skip: !source || q.length < MIN_CHARS });
    const preview = useSongPreview();
    /** A row: the song of the player plays or pauses, any other song is loaded into the player and starts. */
    const choose = (t: FlashbackMusicTrack) =>
        preview.song?.source === t.source && preview.song.id === t.id ? preview.toggle() : preview.load(t);
    const isAdded = (t: FlashbackMusicTrack) => added.some((s) => s.source === t.source && s.id === t.id);

    return (
        <Dialog
            open
            onClose={onClose}
            container={portalContainer.current}
            fullWidth
            maxWidth="sm"
            slotProps={{ paper: { sx: { height: "min(80vh, 640px)" } } }}
        >
            <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                Add songs
                {!!sources && sources.length > 1 && (
                    <TextField
                        select
                        size="small"
                        variant="standard"
                        value={source ?? ""}
                        onChange={(e) => setChosen(e.target.value)}
                        sx={{ minWidth: 90 }}
                        slotProps={{
                            select: { MenuProps: { container: portalContainer.current } },
                            htmlInput: { "aria-label": "Music source" },
                        }}
                    >
                        {sources.map((s) => (
                            <MenuItem key={s.id} value={s.id}>
                                {s.label}
                            </MenuItem>
                        ))}
                    </TextField>
                )}
            </DialogTitle>
            <DialogContent sx={{ display: "flex", flexDirection: "column", overflow: "hidden" }}>
                {sources && !sources.length && <Alert severity="warning">No music source is set up.</Alert>}
                <TextField
                    autoFocus
                    fullWidth
                    size="small"
                    margin="dense"
                    label="Title or artist"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    sx={{ mt: 1, flexShrink: 0 }}
                />
                <Box
                    sx={{
                        flex: 1,
                        minHeight: 0,
                        overflowY: "auto",
                        scrollbarWidth: "thin",
                        scrollbarColor: (theme) => `${theme.palette.action.disabled} transparent`,
                    }}
                >
                    {q.length < MIN_CHARS && !!sources?.length && (
                        <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
                            Type a title or artist to find songs
                        </Typography>
                    )}
                    {search.isFetching && (
                        <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
                            <CircularProgress size={24} />
                        </Box>
                    )}
                    {search.isError && (
                        <Alert severity="error">
                            The search failed{errorCodeOf(search.error) ? ` (${errorCodeOf(search.error)})` : ""}
                        </Alert>
                    )}
                    {search.data && !search.data.length && <Alert severity="info">Nothing found</Alert>}
                    <List dense>
                        {search.data?.map((t) => (
                            <ListItem
                                key={`${t.source}:${t.id}`}
                                disablePadding
                                secondaryAction={
                                    <IconButton
                                        edge="end"
                                        aria-label={`Add ${t.title}`}
                                        disabled={isAdded(t)}
                                        onClick={() => onAdd(toSong(t))}
                                    >
                                        <AddIcon />
                                    </IconButton>
                                }
                            >
                                <ListItemButton
                                    onClick={() => choose(t)}
                                    selected={preview.song?.source === t.source && preview.song.id === t.id}
                                    sx={{ pr: 7 }}
                                >
                                    <ListItemIcon sx={{ minWidth: 32, color: "inherit" }}>
                                        {preview.song?.source === t.source && preview.song.id === t.id && preview.status === "playing" ? (
                                            <PauseIcon fontSize="small" />
                                        ) : (
                                            <PlayArrowIcon fontSize="small" />
                                        )}
                                    </ListItemIcon>
                                    <ListItemText
                                        primary={t.title}
                                        secondary={`${t.artist} · ${t.albumTitle} · ${formatDuration(t.durationSec)}`}
                                        slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
                                    />
                                </ListItemButton>
                            </ListItem>
                        ))}
                    </List>
                </Box>
            </DialogContent>
            <SongPreviewBar
                song={preview.song}
                status={preview.status}
                slow={preview.slow}
                timedOut={preview.timedOut}
                position={preview.position}
                length={preview.length}
                added={!!preview.song && isAdded(preview.song)}
                onToggle={preview.toggle}
                onSeek={preview.seek}
                onAdd={() => preview.song && onAdd(toSong(preview.song))}
            />
            <DialogActions>
                <Button onClick={onClose}>Done</Button>
            </DialogActions>
        </Dialog>
    );
};
