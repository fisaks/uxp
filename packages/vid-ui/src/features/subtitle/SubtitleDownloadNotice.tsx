import { Alert, Snackbar } from "@mui/material";
import { SubtitleDownload, SubtitleDownloadState } from "@vid/common";
import React, { useEffect, useRef, useState } from "react";
import { useAppSelector } from "../../hooks";
import { languageText } from "../rip/PlanLanguages";
import { selectSubtitleDownloads } from "./subtitleSelectors";

const NOTICE_MS = 6000;

type Notice = { key: string; severity: "success" | "info" | "warning"; text: string };

const noticeOf = (download: SubtitleDownload): Notice => {
    const what = `${languageText(download.language)} subtitles for ${download.label}`;
    const fit = download.score === undefined ? undefined : download.score.toFixed(2);
    if (download.state === "needs-attention") {
        return { key: download.id, severity: "warning", text: `${what} fit badly${fit ? ` (fit ${fit})` : ""} and were not saved.` };
    }
    return fit
        ? { key: download.id, severity: "success", text: `${what} downloaded (fit ${fit}).` }
        : { key: download.id, severity: "info", text: `${what} downloaded without a fit check.` };
};

/**
 * Says briefly that a subtitle of one of the items has been downloaded and how well it fits, or that it fits badly. Only what happens while
 * the page is open is told: what was done before it opened is the baseline, not news.
 */
export const SubtitleDownloadNotice: React.FC<{ items: string[] }> = ({ items }) => {
    const state = useAppSelector(selectSubtitleDownloads);
    const seen = useRef<Map<string, SubtitleDownloadState>>();
    const [queue, setQueue] = useState<Notice[]>([]);
    const [open, setOpen] = useState(true);

    useEffect(() => {
        if (!state) return;
        const previous = seen.current;
        seen.current = new Map(state.downloads.map((d) => [d.id, d.state]));
        if (!previous) return;
        const news = state.downloads
            .filter(
                (d) => items.includes(d.item) && (d.state === "done" || d.state === "needs-attention") && previous.get(d.id) !== d.state
            )
            .map(noticeOf);
        if (news.length > 0) setQueue((q) => [...q, ...news]);
    }, [state]);

    const current = queue[0];
    return (
        <Snackbar
            key={current?.key}
            open={current !== undefined && open}
            autoHideDuration={NOTICE_MS}
            onClose={(_event, reason) => reason !== "clickaway" && setOpen(false)}
            TransitionProps={{
                onExited: () => {
                    setQueue((q) => q.slice(1));
                    setOpen(true);
                },
            }}
        >
            <Alert severity={current?.severity ?? "info"} onClose={() => setOpen(false)}>
                {current?.text}
            </Alert>
        </Snackbar>
    );
};
