import { Box, Button, Card, CardContent, Chip, LinearProgress, Stack, Typography } from "@mui/material";
import { RipItem, RipItemState, RipJob } from "@vid/common";
import React from "react";
import { useAppSelector } from "../../hooks";
import { sendCancelRip, sendDiscardItem, sendRetryJob } from "./ripActions";
import { selectJobs } from "./ripSelectors";

const STATE_TEXT: Record<RipItemState, string> = {
    ripping: "Ripping",
    ripped: "Waiting to convert",
    converting: "Converting",
    verifying: "Checking",
    filing: "Filing",
    done: "In the library",
    failed: "Failed",
    canceled: "Stopped",
    "waiting-for-agent": "Waiting for the agent",
};

const STATE_COLOR: Record<RipItemState, "default" | "success" | "error" | "warning" | "info"> = {
    ripping: "info",
    ripped: "default",
    converting: "info",
    verifying: "info",
    filing: "info",
    done: "success",
    failed: "error",
    canceled: "default",
    "waiting-for-agent": "warning",
};

const RETRYABLE: RipItemState[] = ["failed", "canceled"];
const DISCARDABLE: RipItemState[] = ["done", "failed", "canceled", "waiting-for-agent"];

const jobTitle = ({ match, season }: RipJob) =>
    [match.title, match.year, season === undefined ? undefined : `season ${season}`].filter(Boolean).join(" · ");

const itemTitle = (job: RipJob, item: RipItem) =>
    item.episode === undefined ? `Title #${item.title}` : `Episode ${item.episode} (title #${item.title})`;

const ItemRow: React.FC<{ job: RipJob; item: RipItem }> = ({ job, item }) => (
    <Stack spacing={0.5}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap">
            <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2">{itemTitle(job, item)}</Typography>
                <Chip size="small" color={STATE_COLOR[item.state]} label={STATE_TEXT[item.state]} />
            </Stack>
            <Stack direction="row" spacing={1}>
                {DISCARDABLE.includes(item.state) && (
                    <Button size="small" variant="outlined" color="error" onClick={() => sendDiscardItem(job.id, item.title)}>
                        {item.state === "done" ? "Remove" : "Discard"}
                    </Button>
                )}
            </Stack>
        </Stack>
        {(item.state === "ripping" || item.state === "converting") && (
            <Stack direction="row" spacing={1} alignItems="center">
                <LinearProgress
                    sx={{ flexGrow: 1 }}
                    variant={item.percent === undefined ? "indeterminate" : "determinate"}
                    value={item.percent}
                />
                {item.percent !== undefined && <Typography variant="caption">{item.percent} %</Typography>}
            </Stack>
        )}
        {item.state === "ripping" && item.stage && (
            <Typography variant="caption" color="text.secondary">
                {item.stage}
            </Typography>
        )}
        {item.error && (
            <Typography variant="caption" color="error">
                {item.error}
            </Typography>
        )}
    </Stack>
);

/** What the ripped discs are turning into: every title on its way to the library, with a way to try again or let go of one that failed. */
export const RipJobs: React.FC = () => {
    const jobs = useAppSelector(selectJobs);
    if (!jobs?.length) {
        return null;
    }
    return (
        <Stack spacing={1.5}>
            <Typography variant="h6">Ripped discs</Typography>
            {[...jobs].reverse().map((job) => (
                <Card key={job.id} variant="outlined">
                    <CardContent>
                        <Stack spacing={1}>
                            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                                <Box>
                                    <Typography variant="subtitle1">{jobTitle(job)}</Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {new Date(job.createdAt).toLocaleString()}
                                    </Typography>
                                </Box>
                                <Stack direction="row" spacing={1}>
                                    {job.items.some((item) => RETRYABLE.includes(item.state)) && (
                                        <Button size="small" variant="outlined" onClick={() => sendRetryJob(job.id)}>
                                            Retry failed
                                        </Button>
                                    )}
                                    {job.items.some((item) => item.state === "ripping") && (
                                        <Button
                                            size="small"
                                            variant="outlined"
                                            color="error"
                                            onClick={() => sendCancelRip(job.agentId, job.drive)}
                                        >
                                            Stop ripping
                                        </Button>
                                    )}
                                </Stack>
                            </Stack>
                            {job.items.map((item) => (
                                <ItemRow key={item.title} job={job} item={item} />
                            ))}
                        </Stack>
                    </CardContent>
                </Card>
            ))}
        </Stack>
    );
};
