import CloseIcon from "@mui/icons-material/Close";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import { Box, Button, Chip, IconButton, Typography } from "@mui/material";
import { FlashbackSong } from "@pic/common";
import React, { useState } from "react";
import { useUndo } from "../../common/UndoProvider";
import { useAppSelector } from "../../hooks";
import { useAddFlashbackSongMutation, useOrderFlashbackSongsMutation, useRemoveFlashbackSongMutation } from "./flashback.api";
import { songKey } from "./flashbackSlice";
import { formatDuration } from "./flashback.util";
import { MusicPickerDialog } from "./MusicPickerDialog";
import { SortableItems } from "./SortableItems";

/** The songs in play order: drag to move, the cross takes one out. A song the music source no longer has is marked. */
export const FlashbackSongs = ({ songs }: { songs: FlashbackSong[] }) => {
    const [picking, setPicking] = useState(false);
    const [add] = useAddFlashbackSongMutation();
    const [remove] = useRemoveFlashbackSongMutation();
    const [order] = useOrderFlashbackSongsMutation();
    const showUndo = useUndo();
    const missing = useAppSelector((root) => root.flashback.missingSongs);
    /** Takes the song out; Undo puts it back in the place it had. */
    const takeOut = async (song: FlashbackSong) => {
        const before = songs.map(({ source, id }) => ({ source, id }));
        await remove({ source: song.source, id: song.id }).unwrap();
        showUndo("Song taken out", async () => {
            const { source, id, title, artist, durationSec, gainDb } = song;
            await add({ source, id, title, artist, durationSec, gainDb }).unwrap();
            await order(before).unwrap();
        });
    };
    return (
        <Box>
            <Box sx={{ display: "flex", alignItems: "center", mb: 0.5 }}>
                <Typography variant="subtitle2" sx={{ flex: 1 }}>
                    Music
                </Typography>
                <Button size="small" onClick={() => setPicking(true)}>
                    Add songs
                </Button>
            </Box>
            {!songs.length && (
                <Typography variant="body2" color="text.secondary">
                    No music: the video is silent.
                </Typography>
            )}
            <SortableItems
                items={songs}
                getKey={(s) => `${s.source}:${s.id}`}
                onChange={(next) => {
                    const ref = ({ source, id }: FlashbackSong) => ({ source, id });
                    const before = songs.map(ref);
                    void order(next.map(ref))
                        .unwrap()
                        .then(() => showUndo("Song moved", async () => void (await order(before).unwrap())));
                }}
                layout="list"
                onItemKey={(e, s) => {
                    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
                        e.preventDefault(); // the browser would bookmark the page
                        void takeOut(s);
                    }
                }}
                renderItem={(s) => (
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, py: 0.25 }}>
                        <DragIndicatorIcon fontSize="small" color="disabled" />
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="body2" noWrap>
                                {s.title}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" noWrap component="div">
                                {s.artist} · {formatDuration(s.durationSec)}
                            </Typography>
                        </Box>
                        {(s.missing || missing.includes(songKey(s))) && <Chip size="small" color="error" label="Missing" />}
                        <IconButton size="small" aria-label={`Take out ${s.title}`} onClick={() => void takeOut(s)}>
                            <CloseIcon fontSize="small" />
                        </IconButton>
                    </Box>
                )}
            />
            {picking && <MusicPickerDialog added={songs} onAdd={(song) => void add(song)} onClose={() => setPicking(false)} />}
        </Box>
    );
};
