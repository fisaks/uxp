import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import CloseIcon from "@mui/icons-material/Close";
import DownloadIcon from "@mui/icons-material/Download";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { Box, Dialog, IconButton, Typography } from "@mui/material";
import { TimelineDay, TimelinePhoto } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { useGetPhotoInfoQuery, useGetTimelineDayQuery } from "../timeline/timeline.api";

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
        ["Taken", `${new Date(data.takenAt).toLocaleString()}${data.takenAtSource === "mtime" ? " (guessed)" : data.takenAtSource === "manual" ? " (set by hand)" : ""}`],
        ["Camera", data.cameraModel ?? "-"],
        ["Size", data.width && data.height ? `${data.width} × ${data.height}` : "-"],
        ["File", `${formatSize(data.size)}, ${data.mimeType}`],
        ["Path", data.relPath],
    ];
    return (
        <Box sx={{ position: "absolute", left: 0, right: 0, bottom: 0, p: 2, bgcolor: "rgba(0,0,0,0.7)", color: "common.white" }}>
            {rows.map(([label, value]) => (
                <Typography key={label} variant="body2" sx={{ wordBreak: "break-all" }}>
                    <b>{label}:</b> {value}
                </Typography>
            ))}
        </Box>
    );
};

/** Full screen view of one photo with arrows, keys and swipe. Moves on through the days like the grid reads (day by day, oldest first inside a day). */
export const PhotoViewer = ({ position, days, onChange, onClose }: Props) => {
    const portalContainer = usePortalContainerRef();
    const [showInfo, setShowInfo] = useState(false);
    const touchStartX = useRef<number | null>(null);

    const dayIndex = days.findIndex((d) => d.date === position.date);
    // The grid shows newest days first, so the day after this one in reading order is the next in the list.
    const afterDate = days[dayIndex + 1]?.date;
    const beforeDate = days[dayIndex - 1]?.date;
    const { data: current } = useGetTimelineDayQuery(position.date);
    const { data: afterDay } = useGetTimelineDayQuery(afterDate ?? "", { skip: !afterDate });
    const { data: beforeDay } = useGetTimelineDayQuery(beforeDate ?? "", { skip: !beforeDate });

    const photo = current?.[position.index];
    const next: { position: ViewerPosition; photo: TimelinePhoto } | undefined =
        current && position.index + 1 < current.length
            ? { position: { date: position.date, index: position.index + 1 }, photo: current[position.index + 1] }
            : afterDate && afterDay?.length
              ? { position: { date: afterDate, index: 0 }, photo: afterDay[0] }
              : undefined;
    const previous: { position: ViewerPosition; photo: TimelinePhoto } | undefined =
        current && position.index > 0
            ? { position: { date: position.date, index: position.index - 1 }, photo: current[position.index - 1] }
            : beforeDate && beforeDay?.length
              ? { position: { date: beforeDate, index: beforeDay.length - 1 }, photo: beforeDay[beforeDay.length - 1] }
              : undefined;

    const goNext = useCallback(() => next && onChange(next.position), [next, onChange]);
    const goPrevious = useCallback(() => previous && onChange(previous.position), [previous, onChange]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "ArrowRight") goNext();
            else if (e.key === "ArrowLeft") goPrevious();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [goNext, goPrevious]);

    // Warm the browser cache with the neighbours so the next step is instant.
    useEffect(() => {
        [next?.photo, previous?.photo].forEach((p) => {
            if (p) new Image().src = previewUrl(p);
        });
    }, [next?.photo, previous?.photo]);

    return (
        <Dialog fullScreen open container={portalContainer.current} onClose={onClose} PaperProps={{ sx: { bgcolor: "common.black" } }}>
            <Box
                sx={{ position: "relative", width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", touchAction: "pan-y" }}
                onTouchStart={(e) => (touchStartX.current = e.touches[0].clientX)}
                onTouchEnd={(e) => {
                    if (touchStartX.current === null) return;
                    const dx = e.changedTouches[0].clientX - touchStartX.current;
                    touchStartX.current = null;
                    if (dx <= -SWIPE_PX) goNext();
                    else if (dx >= SWIPE_PX) goPrevious();
                }}
            >
                {photo && <img key={photo.id} src={previewUrl(photo)} alt="" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />}
                <Box sx={{ position: "absolute", top: 0, right: 0, display: "flex", p: 1 }}>
                    {photo && (
                        <IconButton sx={{ color: "common.white" }} component="a" href={apiUrl(`photos/${photo.id}/original`)} target="_blank" aria-label="Open the original">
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
                {previous && (
                    <IconButton sx={{ position: "absolute", left: 8, color: "common.white", display: { xs: "none", sm: "inline-flex" } }} onClick={goPrevious} aria-label="Previous">
                        <ChevronLeftIcon fontSize="large" />
                    </IconButton>
                )}
                {next && (
                    <IconButton sx={{ position: "absolute", right: 8, color: "common.white", display: { xs: "none", sm: "inline-flex" } }} onClick={goNext} aria-label="Next">
                        <ChevronRightIcon fontSize="large" />
                    </IconButton>
                )}
                {showInfo && photo && <InfoPanel photoId={photo.id} />}
            </Box>
        </Dialog>
    );
};
