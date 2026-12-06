import { Alert, Box, Button, Chip, List, ListItem, ListItemText, Stack, Typography } from "@mui/material";
import { SubtitleDownload, SubtitleDownloadState } from "@vid/common";
import React from "react";
import { useAppSelector } from "../../hooks";
import { languageText } from "../rip/PlanLanguages";
import { useActionError } from "../rip/useActionError";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { sendSubtitleCancel, sendSubtitleClearDone, sendSubtitleRetry } from "./subtitleActions";
import { selectSubtitleDownloads } from "./subtitleSelectors";

const STATE_TEXT: Record<SubtitleDownloadState, string> = {
    queued: "Queued",
    searching: "Searching",
    downloading: "Downloading",
    done: "Done",
    "not-found": "Not found",
    failed: "Failed",
    "waiting-for-quota": "Waiting for quota",
    "needs-attention": "Needs attention",
};

const STATE_COLOR: Record<SubtitleDownloadState, "default" | "success" | "warning" | "error" | "info"> = {
    queued: "default",
    searching: "info",
    downloading: "info",
    done: "success",
    "not-found": "warning",
    failed: "error",
    "waiting-for-quota": "warning",
    "needs-attention": "warning",
};

const RETRYABLE: SubtitleDownloadState[] = ["not-found", "failed", "needs-attention"];
const ACTIVE: SubtitleDownloadState[] = ["queued", "searching", "downloading", "waiting-for-quota"];

/** The fit is shown for what was downloaded, so the user can see how far off a subtitle that was not saved was. */
const detailText = ({ error, score, resumesAt, state }: SubtitleDownload) =>
    [
        state === "waiting-for-quota" && resumesAt ? `Tries again ${new Date(resumesAt).toLocaleString()}` : undefined,
        score !== undefined ? `Fit ${score.toFixed(2)}` : undefined,
        error,
    ]
        .filter(Boolean)
        .join(" · ");

/** The queue of the subtitle downloads: what waits for the daily quota of OpenSubtitles, what is done and what the user must look at. */
export const SubtitleQueuePage: React.FC = () => {
    const state = useAppSelector(selectSubtitleDownloads);
    const { error, run } = useActionError();
    if (!state) return null;
    const { enabled, remaining, downloads } = state;
    const hasDone = downloads.some((d) => d.state === "done");

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1} sx={{ mb: 1 }}>
                <Typography variant="h5">Subtitle downloads</Typography>
                {hasDone && (
                    <Button size="small" variant="outlined" onClick={() => run(sendSubtitleClearDone)}>
                        Clear done
                    </Button>
                )}
            </Stack>
            {!enabled && <Alert severity="info">There is no OpenSubtitles account set up, so nothing can be downloaded.</Alert>}
            {enabled && remaining !== undefined && (
                <Typography color="text.secondary" sx={{ mb: 1 }}>
                    {remaining} downloads left today. The quota is reset at midnight UTC.
                </Typography>
            )}
            {error && (
                <Alert severity="error" sx={{ mb: 1 }}>
                    {error}
                </Alert>
            )}
            {enabled && downloads.length === 0 && <Typography color="text.secondary">Nothing is queued.</Typography>}
            <List disablePadding>
                {downloads.map((d) => (
                    <ListItem key={d.id} disableGutters divider sx={{ alignItems: "flex-start", flexWrap: "wrap", gap: 1 }}>
                        <ListItemText
                            sx={{ minWidth: 200, flex: 1 }}
                            primary={`${d.label} · ${languageText(d.language)}`}
                            secondary={detailText(d) || undefined}
                        />
                        <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
                            <Chip size="small" color={STATE_COLOR[d.state]} label={STATE_TEXT[d.state]} />
                            {RETRYABLE.includes(d.state) && (
                                <Button size="small" onClick={() => run(() => sendSubtitleRetry(d.id))}>
                                    Retry
                                </Button>
                            )}
                            <Button size="small" color="error" onClick={() => run(() => sendSubtitleCancel(d.id))}>
                                {ACTIVE.includes(d.state) ? "Cancel" : "Remove"}
                            </Button>
                        </Stack>
                    </ListItem>
                ))}
            </List>
        </Box>
    );
};
