import AddIcon from "@mui/icons-material/Add";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { Box, Button, CircularProgress, IconButton, Slider, Typography } from "@mui/material";
import { FlashbackMusicTrack } from "@pic/common";
import React, { useState } from "react";
import { formatDuration } from "./flashback.util";
import { PreviewStatus } from "./useSongPreview";

/** The player of the song picker: the song being listened to, play/pause, a seek bar and Add. Nothing shows until a song is chosen. */
export const SongPreviewBar = ({
    song,
    status,
    slow,
    timedOut,
    position,
    length,
    added,
    onToggle,
    onSeek,
    onAdd,
}: {
    song?: FlashbackMusicTrack;
    status: PreviewStatus;
    /** Still waiting for the first sound after a few seconds. */
    slow?: boolean;
    /** The wait was given up. */
    timedOut?: boolean;
    position: number;
    length: number;
    added: boolean;
    onToggle: () => void;
    onSeek: (sec: number) => void;
    onAdd: () => void;
}) => {
    const [dragging, setDragging] = useState<number>();
    if (!song) return null;
    const canSeek = (status === "playing" || status === "paused") && length > 0;

    return (
        <Box sx={{ px: 3, py: 1, borderTop: 1, borderColor: "divider" }}>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" noWrap>
                        {song.title}
                    </Typography>
                    <Typography variant="caption" color={status === "error" ? "error" : "text.secondary"} noWrap component="div">
                        {status === "error"
                            ? timedOut
                                ? "Fetching took too long. Press play to try again"
                                : "The song could not be played. Press play to try again"
                            : status === "loading" && !position
                              ? slow
                                  ? "Fetching the song, a new one can take a minute…"
                                  : "Fetching…"
                              : song.artist}
                    </Typography>
                </Box>
                <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={added} onClick={onAdd}>
                    {added ? "Added" : "Add"}
                </Button>
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <IconButton aria-label={status === "playing" ? "Pause" : "Play"} onClick={onToggle}>
                    {status === "loading" ? <CircularProgress size={24} /> : status === "playing" ? <PauseIcon /> : <PlayArrowIcon />}
                </IconButton>
                <Typography variant="caption" sx={{ minWidth: 36, textAlign: "right" }}>
                    {formatDuration(dragging ?? position)}
                </Typography>
                <Slider
                    size="small"
                    min={0}
                    max={length || 1}
                    step={1}
                    value={Math.min(dragging ?? position, length || 1)}
                    disabled={!canSeek}
                    aria-label="Position"
                    onChange={(_, v) => setDragging(v as number)}
                    onChangeCommitted={(_, v) => {
                        setDragging(undefined);
                        onSeek(v as number);
                    }}
                />
                <Typography variant="caption" sx={{ minWidth: 36 }}>
                    {formatDuration(length)}
                </Typography>
            </Box>
        </Box>
    );
};
