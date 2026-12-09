import CheckIcon from "@mui/icons-material/Check";
import { Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Typography } from "@mui/material";
import { MovieCopyState, MovieItem } from "@vid/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect } from "react";
import { VideoAppBrowserWebSocketManager } from "../../app/VideoBrowserWebSocketManager";
import { useAppSelector } from "../../hooks";
import { useCancelMovieCopyMutation, useRequestMovieCopyMutation } from "./movie.api";
import { copyKey } from "./movieCopySlice";
import { playsAc3 } from "./movieUrls";

type PrepareAudioDialogProps = {
    item: MovieItem;
    open: boolean;
    onClose: () => void;
};

/** What a copy is for: the stereo one plays in a browser that cannot play Dolby, the plain one on a Chromecast or a home theater. */
const copyLabel = (copy: MovieCopyState, track: string) => `${track}, ${copy.stereo ? "browser (stereo)" : "TV (surround)"}`;

const CopyRow: React.FC<{ copy: MovieCopyState; label: string; onPrepare: () => void; onCancel: () => void }> = ({ copy, label, onPrepare, onCancel }) => {
    const { status, percent, playing } = copy;
    return (
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
            <Typography sx={{ flex: 1 }}>{label}</Typography>
            {status === "done" && <CheckIcon color="success" aria-label="Ready" />}
            {status === "queued" && (
                <Stack direction="row" alignItems="center" gap={1} flexShrink={0}>
                    <Typography color="text.secondary">Waiting</Typography>
                    {!playing && (
                        <Button size="small" color="inherit" onClick={onCancel}>
                            Cancel
                        </Button>
                    )}
                </Stack>
            )}
            {(status === "copying" || status === "indexing") && (
                <Stack direction="row" alignItems="center" gap={1} flexShrink={0}>
                    <CircularProgress size={18} variant={percent === undefined ? "indeterminate" : "determinate"} value={percent} />
                    {percent !== undefined && <Typography color="text.secondary" noWrap>{Math.round(percent)} %</Typography>}
                    {!playing && (
                        <Button size="small" color="inherit" onClick={onCancel}>
                            Cancel
                        </Button>
                    )}
                </Stack>
            )}
            {(status === "idle" || status === "failed") && (
                <Button size="small" color={status === "failed" ? "error" : "primary"} onClick={onPrepare}>
                    {status === "failed" ? "Retry" : "Prepare"}
                </Button>
            )}
        </Stack>
    );
};

/**
 * Makes the copies of a film with its audio tracks ahead, so switching the track while watching does not have to wait. Shows which copies are
 * ready, and the progress of those being made. The browser copy is the one of this browser; the TV copy is for a Chromecast.
 */
export const PrepareAudioDialog: React.FC<PrepareAudioDialogProps> = ({ item, open, onClose }) => {
    const portalContainer = usePortalContainerRef();
    const [requestMovieCopy] = useRequestMovieCopyMutation();
    const [cancelMovieCopy] = useCancelMovieCopyMutation();
    const copies = useAppSelector((root) => root.movieCopy.copies);

    // The answer arrives as `movie_copies` and fills the store; later changes come as `movie_copy_state`.
    useEffect(() => {
        if (open) VideoAppBrowserWebSocketManager.getInstance().sendMessage({ action: "movie_copies", payload: { id: item.id } });
    }, [open, item.id]);

    const rows = item.audioTracks.flatMap(({ index, label }) =>
        [false, true].flatMap((stereo) => {
            const copy = copies[copyKey(item.id, index, stereo)];
            return copy ? [{ copy, label: copyLabel(copy, label) }] : [];
        })
    );
    // The copy this browser plays is shown first.
    const own = !playsAc3();
    rows.sort((a, b) => Number(b.copy.stereo === own) - Number(a.copy.stereo === own));

    return (
        <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" container={portalContainer.current}>
            <DialogTitle>Prepare audio</DialogTitle>
            <DialogContent>
                <DialogContentText sx={{ mb: 2 }}>
                    A big film takes minutes to prepare, one copy at a time. You can leave this open, close it, or watch meanwhile.
                </DialogContentText>
                <Stack gap={1.5}>
                    {rows.length === 0 ? (
                        <Typography color="text.secondary">Nothing to prepare: the audio of this film plays as it is.</Typography>
                    ) : (
                        rows.map(({ copy, label }) => (
                            <CopyRow
                                key={copyKey(copy.id, copy.audio, copy.stereo)}
                                copy={copy}
                                label={label}
                                onPrepare={() => void requestMovieCopy({ id: item.id, audio: copy.audio, stereo: copy.stereo })}
                                onCancel={() => void cancelMovieCopy({ id: item.id, audio: copy.audio, stereo: copy.stereo })}
                            />
                        ))
                    )}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
};
