import VolumeUpIcon from "@mui/icons-material/VolumeUp";
import { Button, CircularProgress, Menu, MenuItem, Typography } from "@mui/material";
import { MovieAudioTrack } from "@vid/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";

type AudioButtonProps = {
    tracks: MovieAudioTrack[];
    /** The index of the track that plays. */
    selected: number;
    onChange: (index: number) => void;
    /** Only the icon, for a row of buttons that has little room. The menu still shows the tracks and which one plays. */
    compact?: boolean;
    /** The track that is being prepared. The menu is then disabled, and the button shows it. */
    pending?: number;
    /** How far the preparing is, 0 to 100, when it is known. */
    percent?: number;
};

/** Shows the audio track that plays, e.g. `English`, and a menu with the tracks of the film. */
export const AudioButton: React.FC<AudioButtonProps> = ({ tracks, selected, onChange, compact, pending, percent }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const busy = pending !== undefined;
    const progress = busy ? <CircularProgress size={18} variant={percent === undefined ? "indeterminate" : "determinate"} value={percent} /> : <VolumeUpIcon />;
    return (
        <>
            {compact ? (
                <TooltipIconButton
                    size="small"
                    tooltip={busy ? `Preparing ${tracks[pending]?.label}${percent === undefined ? "" : ` ${Math.round(percent)} %`}` : `Audio: ${tracks[selected]?.label}`}
                    tooltipPortal={portalContainer}
                    disabled={busy}
                    onClick={(e) => setAnchor(e.currentTarget)}
                >
                    {progress}
                </TooltipIconButton>
            ) : (
                <Button
                    size="small"
                    aria-label="Audio track"
                    startIcon={progress}
                    disabled={busy}
                    sx={{ px: 1 }}
                    onClick={(e) => setAnchor(e.currentTarget)}
                >
                    {busy ? `Preparing ${tracks[pending]?.label}${percent === undefined ? "" : ` ${Math.round(percent)} %`}` : tracks[selected]?.label}
                </Button>
            )}
            <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)} container={() => portalContainer.current}>
                {tracks.map(({ index, label }) => (
                    <MenuItem
                        key={index}
                        selected={index === selected}
                        onClick={() => {
                            setAnchor(null);
                            onChange(index);
                        }}
                    >
                        {label}
                    </MenuItem>
                ))}
            </Menu>
        </>
    );
};

type AudioSwitchHintProps = {
    tracks: MovieAudioTrack[];
    pending?: number;
    percent?: number;
    failed: boolean;
};

/** Says what is going on while a track is prepared, or that it failed; nothing otherwise. */
export const AudioSwitchHint: React.FC<AudioSwitchHintProps> = ({ tracks, pending, percent, failed }) => {
    if (pending === undefined && !failed) return null;
    return (
        <Typography variant="caption" color={failed ? "error" : "text.secondary"}>
            {failed
                ? "The audio could not be prepared"
                : `Preparing ${tracks[pending!]?.label}${percent === undefined ? "" : ` ${Math.round(percent)} %`}, the film switches when done`}
        </Typography>
    );
};
