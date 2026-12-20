import AddIcon from "@mui/icons-material/Add";
import {
    Alert,
    Button,
    CircularProgress,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    IconButton,
    List,
    ListItem,
    ListItemText,
    MenuItem,
    TextField,
} from "@mui/material";
import { FlashbackMusicTrack, FlashbackSong } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useState } from "react";
import { useGetMusicSourcesQuery, useSearchMusicQuery } from "./flashback.api";
import { errorCodeOf, formatDuration } from "./flashback.util";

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
    const isAdded = (t: FlashbackMusicTrack) => added.some((s) => s.source === t.source && s.id === t.id);

    return (
        <Dialog open onClose={onClose} container={portalContainer.current} fullWidth maxWidth="sm">
            <DialogTitle>Add songs</DialogTitle>
            <DialogContent>
                {sources && !sources.length && <Alert severity="warning">No music source is set up.</Alert>}
                {!!sources && sources.length > 1 && (
                    <TextField
                        select
                        size="small"
                        label="From"
                        value={source ?? ""}
                        onChange={(e) => setChosen(e.target.value)}
                        sx={{ mt: 1, mr: 1, minWidth: 140 }}
                        slotProps={{ select: { MenuProps: { container: portalContainer.current } } }}
                    >
                        {sources.map((s) => (
                            <MenuItem key={s.id} value={s.id}>
                                {s.label}
                            </MenuItem>
                        ))}
                    </TextField>
                )}
                <TextField
                    autoFocus
                    fullWidth
                    size="small"
                    margin="dense"
                    label="Title or artist"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    sx={{ mt: 1 }}
                />
                {search.isFetching && <CircularProgress size={24} sx={{ m: 1 }} />}
                {search.isError && (
                    <Alert severity="error">The search failed{errorCodeOf(search.error) ? ` (${errorCodeOf(search.error)})` : ""}</Alert>
                )}
                {search.data && !search.data.length && <Alert severity="info">Nothing found</Alert>}
                <List dense>
                    {search.data?.map((t) => (
                        <ListItem
                            key={`${t.source}:${t.id}`}
                            disableGutters
                            secondaryAction={
                                <IconButton edge="end" aria-label={`Add ${t.title}`} disabled={isAdded(t)} onClick={() => onAdd(toSong(t))}>
                                    <AddIcon />
                                </IconButton>
                            }
                        >
                            <ListItemText
                                primary={t.title}
                                secondary={`${t.artist} · ${t.albumTitle} · ${formatDuration(t.durationSec)}`}
                                slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
                            />
                        </ListItem>
                    ))}
                </List>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Done</Button>
            </DialogActions>
        </Dialog>
    );
};
