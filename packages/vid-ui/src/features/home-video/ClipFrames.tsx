import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ImageIcon from "@mui/icons-material/Image";
import { Box, ButtonBase, Collapse, IconButton, Stack, Typography } from "@mui/material";
import { HomeVideoClip } from "@vid/common";
import React, { useState } from "react";
import { frameUrl } from "../../api/home-video-urls";
import { formatDuration } from "./clipFormat";
import { useSetPosterMutation } from "./home-video.api";

const THUMB_WIDTH = 160;
/** A clip with no chapters gets about one frame per this many seconds, between the least and the most. */
const SECONDS_PER_FRAME = 30;
const LEAST_FRAMES = 4;
const MOST_FRAMES = 12;
/** A clip shorter than this is not worth a strip: the player shows it all. */
const SHORTEST_CLIP_SECONDS = 20;

/** The places of the frames: the starts of the chapters when the file has them, else evenly spaced over the clip. */
export const framePlaces = (clip: HomeVideoClip): number[] => {
    if (clip.chapters.length > 0) {
        return clip.chapters;
    }
    if (clip.durationSeconds < SHORTEST_CLIP_SECONDS) {
        return [];
    }
    const count = Math.min(MOST_FRAMES, Math.max(LEAST_FRAMES, Math.round(clip.durationSeconds / SECONDS_PER_FRAME)));
    return Array.from({ length: count }, (_, i) => Math.floor(((i + 0.5) / count) * clip.durationSeconds));
};

/**
 * A strip of frames from the clip (it scrolls sideways on a phone and wraps into rows on a desktop): one for each chapter, or evenly spaced when the file has no chapters. A tap jumps the
 * player there; the picture button makes the frame the poster of the clip.
 */
export const ClipFrames: React.FC<{ clip: HomeVideoClip; onJump: (sec: number) => void }> = ({ clip, onJump }) => {
    const [open, setOpen] = useState(false);
    const [setPoster] = useSetPosterMutation();
    const places = framePlaces(clip);
    if (places.length === 0) {
        return null;
    }

    return (
        <Box sx={{ mb: 1.5 }}>
            <ButtonBase onClick={() => setOpen(!open)} aria-expanded={open} sx={{ gap: 0.5, py: 0.5, borderRadius: 1 }}>
                {open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                <Typography variant="subtitle2">{clip.chapters.length > 0 ? "Chapters" : "Frames"} ({places.length})</Typography>
            </ButtonBase>
            <Collapse in={open} unmountOnExit>
                <Stack direction="row" sx={{ gap: 1, py: 0.5, flexWrap: { xs: "nowrap", sm: "wrap" }, overflowX: { xs: "auto", sm: "visible" } }}>
                    {places.map((sec) => (
                        <Box key={sec} sx={{ flexShrink: 0, width: THUMB_WIDTH, position: "relative" }}>
                            <ButtonBase onClick={() => onJump(sec)} sx={{ display: "block", width: "100%", textAlign: "left" }}>
                                <Box
                                    component="img"
                                    src={frameUrl(clip.id, sec)}
                                    alt=""
                                    loading="lazy"
                                    sx={{ display: "block", width: "100%", aspectRatio: "16 / 9", objectFit: "cover", borderRadius: 0.5, bgcolor: "common.black" }}
                                />
                                <Typography variant="caption" color="text.secondary">
                                    {formatDuration(sec)}
                                </Typography>
                            </ButtonBase>
                            <IconButton
                                size="small"
                                aria-label="Use as poster"
                                title="Use as poster"
                                onClick={() => void setPoster({ id: clip.id, request: { sec } })}
                                sx={{ position: "absolute", right: 2, bottom: 2, color: "common.white", bgcolor: "rgba(0,0,0,0.55)", "&:hover": { bgcolor: "rgba(0,0,0,0.75)" } }}
                            >
                                <ImageIcon fontSize="small" />
                            </IconButton>
                        </Box>
                    ))}
                </Stack>
            </Collapse>
        </Box>
    );
};
