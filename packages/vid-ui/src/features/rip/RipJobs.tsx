import { Alert, Box, Button, Card, CardContent, Chip, LinearProgress, Stack, Typography } from "@mui/material";
import { MovieCategory, RIP_UPLOAD_STAGE, RipItem, RipItemState, RipJob } from "@vid/common";
import React from "react";
import { useAppSelector } from "../../hooks";
import { sizeText } from "./DiscIdentityBlock";
import { languageText } from "./PlanLanguages";
import { sendCancelRip, sendDiscardItem, sendRetryJob } from "./ripActions";
import { useActionError } from "./useActionError";
import { selectJobs } from "./ripSelectors";

export const STATE_TEXT: Record<RipItemState, string> = {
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

const CATEGORY_TEXT: Record<MovieCategory, string> = { movies: "Movies", kids: "Kids' movies", tv: "TV series" };

/** What the plan said: the languages that are kept (the original marked) and where the files go. */
const planText = (job: RipJob): string => {
    const audio = job.audioLanguages.map((language) =>
        language === job.match.originalLanguage ? `${languageText(language)} (original)` : languageText(language)
    );
    const subtitles = job.subtitleLanguages.map(languageText);
    return [
        `Audio: ${audio.join(", ") || "-"}`,
        `Subtitles: ${subtitles.join(", ") || "none"}`,
        `Goes to: ${CATEGORY_TEXT[job.items[0]?.category ?? "movies"]}`,
    ].join(" · ");
};

const jobTitle = ({ match, season }: RipJob) =>
    [match.title, match.year, season === undefined ? undefined : `season ${season}`].filter(Boolean).join(" · ");

const itemTitle = (job: RipJob, item: RipItem) =>
    item.episode === undefined ? `Title #${item.title}` : `Episode ${item.episode} (title #${item.title})`;

type Run = ReturnType<typeof useActionError>["run"];

const ItemRow: React.FC<{ job: RipJob; item: RipItem; run: Run }> = ({ job, item, run }) => (
    <Stack spacing={0.5}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap">
            <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2">{itemTitle(job, item)}</Typography>
                <Chip size="small" color={STATE_COLOR[item.state]} label={item.state === "converting" && item.stage === RIP_UPLOAD_STAGE ? "Sending to VID" : STATE_TEXT[item.state]} />
            </Stack>
            <Stack direction="row" spacing={1}>
                {DISCARDABLE.includes(item.state) && (
                    <Button size="small" variant="outlined" color="error" onClick={() => run(() => sendDiscardItem(job.id, item.title))}>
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
        <Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-all" }}>
            {item.file}
        </Typography>
        {(item.state === "ripping" || item.state === "converting") && (
            <Typography variant="caption" color="text.secondary">
                {[item.step === undefined ? undefined : `Step ${item.step} of ${item.steps}`, item.stage ?? (item.state === "converting" ? "Making the MP4" : undefined)]
                    .filter(Boolean)
                    .join(" · ")}
            </Typography>
        )}
        {(item.sizeBytes !== undefined || item.outputBytes !== undefined) && (
            <Typography variant="caption" color="text.secondary">
                {[item.sizeBytes !== undefined && `MKV ${sizeText(item.sizeBytes)}`, item.outputBytes !== undefined && `MP4 ${sizeText(item.outputBytes)}`].filter(Boolean).join(" · ")}
            </Typography>
        )}
        {item.error && (
            <Typography variant="caption" color="error">
                {item.error}
            </Typography>
        )}
    </Stack>
);

const JobCard: React.FC<{ job: RipJob }> = ({ job }) => {
    const { error, run } = useActionError();
    return (
        <Card variant="outlined">
            <CardContent>
                <Stack spacing={1}>
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                        <Box>
                            <Typography variant="subtitle1">{jobTitle(job)}</Typography>
                            <Typography variant="caption" color="text.secondary">
                                {new Date(job.createdAt).toLocaleString()}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block">
                                {planText(job)}
                            </Typography>
                        </Box>
                        <Stack direction="row" spacing={1}>
                            {job.items.some((item) => RETRYABLE.includes(item.state)) && (
                                <Button size="small" variant="outlined" onClick={() => run(() => sendRetryJob(job.id))}>
                                    Retry failed
                                </Button>
                            )}
                            {job.items.some((item) => item.state === "ripping") && (
                                <Button
                                    size="small"
                                    variant="outlined"
                                    color="error"
                                    onClick={() => run(() => sendCancelRip(job.agentId, job.drive))}
                                >
                                    Stop ripping
                                </Button>
                            )}
                        </Stack>
                    </Stack>
                    {error && <Alert severity="error">{error}</Alert>}
                    {job.items.map((item) => (
                        <ItemRow key={item.title} job={job} item={item} run={run} />
                    ))}
                </Stack>
            </CardContent>
        </Card>
    );
};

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
                <JobCard key={job.id} job={job} />
            ))}
        </Stack>
    );
};
