import CastConnectedIcon from "@mui/icons-material/CastConnected";
import CloseIcon from "@mui/icons-material/Close";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import SkipNextIcon from "@mui/icons-material/SkipNext";
import SkipPreviousIcon from "@mui/icons-material/SkipPrevious";
import SlideshowIcon from "@mui/icons-material/Slideshow";
import StopIcon from "@mui/icons-material/Stop";
import { Alert, Box, Paper, Typography } from "@mui/material";
import { CastSlideshowState } from "@pic/common";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { useAppSelector } from "../../hooks";
import { Slideshow } from "../slideshow/Slideshow";
import { CastAction, useCastCommandMutation, useLazyGetCastPhotosQuery } from "./cast.api";
import { selectCastShows } from "./castSelectors";

/** A slideshow that runs on a Chromecast, with its remote control. Shown on every page while one runs, so a reload or a closed slideshow does not lose it. */
const Show = ({ show }: { show: CastSlideshowState }) => {
    const portalContainer = usePortalContainerRef();
    const [command] = useCastCommandMutation();
    const [loadPhotos, photos] = useLazyGetCastPhotosQuery();
    const [open, setOpen] = useState(false);
    const send = (action: CastAction) => void command({ deviceId: show.deviceId, action });
    return (
        <Paper elevation={6} sx={{ display: "flex", alignItems: "center", gap: 1, p: 0.5, pr: 1 }}>
            {show.photoId !== undefined ? (
                <Box component="img" src={apiUrl(`photos/${show.photoId}/image/thumb`)} alt="" sx={{ width: 48, height: 48, objectFit: "cover", borderRadius: 1 }} />
            ) : (
                <CastConnectedIcon sx={{ m: 1.5 }} color="primary" />
            )}
            <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" noWrap>
                    Casting to {show.deviceName}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                    {show.pos + 1} / {show.total}
                    {show.playing ? "" : " · paused"}
                </Typography>
            </Box>
            <TooltipIconButton
                tooltip="Open in the browser, with the interval and the other settings"
                tooltipPortal={portalContainer}
                onClick={() => void loadPhotos(show.deviceId, false).unwrap().then(() => setOpen(true))}
            >
                <SlideshowIcon />
            </TooltipIconButton>
            <TooltipIconButton tooltip="Previous" tooltipPortal={portalContainer} onClick={() => send("previous")}>
                <SkipPreviousIcon />
            </TooltipIconButton>
            <TooltipIconButton tooltip={show.playing ? "Pause" : "Play"} tooltipPortal={portalContainer} onClick={() => send(show.playing ? "pause" : "play")}>
                {show.playing ? <PauseIcon /> : <PlayArrowIcon />}
            </TooltipIconButton>
            <TooltipIconButton tooltip="Next" tooltipPortal={portalContainer} onClick={() => send("next")}>
                <SkipNextIcon />
            </TooltipIconButton>
            <TooltipIconButton tooltip="Stop casting" tooltipPortal={portalContainer} onClick={() => send("stop")}>
                <StopIcon />
            </TooltipIconButton>
            {open && photos.data && <Slideshow photos={photos.data} startIndex={0} attach={show} onClose={() => setOpen(false)} />}
        </Paper>
    );
};

export const CastBar = () => {
    const shows = useAppSelector(selectCastShows);
    // A show that ended with an error comes once; it stays here until it is closed.
    const [errors, setErrors] = useState<CastSlideshowState[]>([]);
    useEffect(() => {
        const failed = shows.filter((show) => show.error);
        if (failed.length) setErrors((old) => [...old.filter((e) => !failed.some((f) => f.deviceId === e.deviceId)), ...failed]);
    }, [shows]);
    const running = shows.filter((show) => !show.error);
    if (!running.length && !errors.length) return null;
    return (
        // Under the slideshow (a dialog), over the page.
        <Box sx={{ position: "fixed", left: 8, right: 8, bottom: { xs: "calc(72px + env(safe-area-inset-bottom))", md: "calc(16px + env(safe-area-inset-bottom))" }, zIndex: 1200, display: "flex", flexDirection: "column", gap: 0.5, maxWidth: 520, mx: "auto" }}>
            {errors.map((e) => (
                <Alert
                    key={e.deviceId}
                    severity="error"
                    action={
                        <TooltipIconButton tooltip="Close" size="small" onClick={() => setErrors((old) => old.filter((x) => x !== e))}>
                            <CloseIcon fontSize="small" />
                        </TooltipIconButton>
                    }
                >
                    Casting to {e.deviceName} ended: {e.error}
                </Alert>
            ))}
            {running.map((show) => (
                <Show key={show.deviceId} show={show} />
            ))}
        </Box>
    );
};
