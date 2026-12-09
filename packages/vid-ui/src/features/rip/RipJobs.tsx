import {
    Alert,
    Autocomplete,
    Box,
    Button,
    Card,
    CardContent,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    LinearProgress,
    Stack,
    TextField,
    Typography,
} from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { EDITION_LABELS, MovieCategory, RIP_UPLOAD_STAGE, RipItem, RipItemState, RipJob } from "@vid/common";
import React from "react";
import { Link } from "react-router-dom";
import { useAppSelector } from "../../hooks";
import { sizeText, speedText } from "./DiscIdentityBlock";
import { languageText } from "./PlanLanguages";
import { sendAddEdition, sendCancelRip, sendDiscardItem, sendReplaceItem, sendReconvertItem, sendRetryJob, sendStopConvert } from "./ripActions";
import { useGetMovieItemsQuery } from "../movie/movie.api";
import { moviePath, seriesPath } from "../movie/movieSections";
import { useActionError } from "./useActionError";
import { selectJobs } from "./ripSelectors";

export const STATE_TEXT: Record<RipItemState, string> = {
    ripping: "Ripping",
    ripped: "Waiting to convert",
    converting: "Converting",
    stopped: "Stopped (not converted)",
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
    stopped: "default",
    verifying: "info",
    filing: "info",
    done: "success",
    failed: "error",
    canceled: "default",
    "waiting-for-agent": "warning",
};

const RETRYABLE: RipItemState[] = ["failed", "canceled"];
const DISCARDABLE: RipItemState[] = ["done", "failed", "canceled", "stopped", "waiting-for-agent"];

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

/** The MKV of the item is on the agent's computer (it was saved) and nothing is working on it: converting it again is possible. */
/** The agent is working on the MP4 (or its subtitle files) of the item: not yet done, not being sent. */
const canStop = (item: RipItem) => item.state === "converting" && item.percent !== 100 && item.stage !== RIP_UPLOAD_STAGE;

const canReconvert = (item: RipItem) =>
    item.sizeBytes !== undefined &&
    (item.state === "failed" ||
        item.state === "stopped" ||
        (item.state === "converting" && (item.percent === 100 || item.stage === RIP_UPLOAD_STAGE)));

/** Discarding deletes the MKV on the agent as well: for an item that is not in the library that is the only copy of the disc's title. */
const losesMkv = (item: RipItem) => item.state !== "done" && item.sizeBytes !== undefined;

/** A title that is to be ripped but that the drive has not begun on: MakeMKV has said nothing about it yet. */
const waitsForDrive = (item: RipItem) => item.state === "ripping" && item.step === undefined && item.percent === undefined;

/** The page of a filed item in the library: its film, or the series of its episode. Undefined while the library does not list the file (an edition other than the default is not in the list). */
const useLibraryPath = (item: RipItem): string | undefined => {
    const { data: items } = useGetMovieItemsQuery(item.category, { skip: item.state !== "done" });
    const filed = items?.find((i) => i.file === item.file);
    if (!filed) return undefined;
    if (filed.category === "tv") return filed.series ? seriesPath(filed.series) : undefined;
    return moviePath(filed.category, filed.id);
};

const ItemRow: React.FC<{ job: RipJob; item: RipItem; run: Run }> = ({ job, item, run }) => {
    const portalContainer = usePortalContainerRef();
    const [confirmDiscard, setConfirmDiscard] = React.useState(false);
    const [confirmReplace, setConfirmReplace] = React.useState(false);
    const [addEdition, setAddEdition] = React.useState(false);
    const [edition, setEdition] = React.useState("");
    const libraryPath = useLibraryPath(item);
    return (
        <Stack spacing={0.5}>
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap">
                <Stack direction="row" spacing={1} alignItems="center">
                    <Typography variant="body2">{itemTitle(job, item)}</Typography>
                    <Chip
                        size="small"
                        color={STATE_COLOR[item.state]}
                        {...(libraryPath ? { component: Link, to: libraryPath, clickable: true } : {})}
                        label={
                            item.state === "converting" && item.stage === RIP_UPLOAD_STAGE
                                ? "Sending to VID"
                                : waitsForDrive(item)
                                  ? "Waiting for the drive"
                                  : STATE_TEXT[item.state]
                        }
                    />
                </Stack>
                <Stack direction="row" spacing={1} flexWrap="wrap">
                    {item.state === "failed" && item.libraryTaken && (
                        <Button size="small" variant="outlined" onClick={() => setConfirmReplace(true)}>
                            Replace
                        </Button>
                    )}
                    {item.state === "failed" && item.libraryTaken && job.match.kind === "movie" && (
                        <Button size="small" variant="outlined" onClick={() => setAddEdition(true)}>
                            Add as edition
                        </Button>
                    )}
                    {canStop(item) && (
                        <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            onClick={() => run(() => sendStopConvert(job.id, item.title))}
                        >
                            Stop
                        </Button>
                    )}
                    {canReconvert(item) && (
                        <Button size="small" variant="outlined" onClick={() => run(() => sendReconvertItem(job.id, item.title))}>
                            Convert again
                        </Button>
                    )}
                    {DISCARDABLE.includes(item.state) && (
                        <Button
                            size="small"
                            variant="outlined"
                            color="error"
                            onClick={() => (losesMkv(item) ? setConfirmDiscard(true) : run(() => sendDiscardItem(job.id, item.title)))}
                        >
                            {item.state === "done" ? "Remove" : "Discard"}
                        </Button>
                    )}
                </Stack>
            </Stack>
            {(item.state === "ripping" || item.state === "converting") && !waitsForDrive(item) && (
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
            {(item.state === "ripping" || item.state === "converting") && !waitsForDrive(item) && (
                <Typography variant="caption" color="text.secondary">
                    {[
                        item.step === undefined ? undefined : `Step ${item.step} of ${item.steps}`,
                        item.stage ?? (item.state === "converting" ? "Making the MP4" : undefined),
                        item.speed && speedText(item.speed),
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                </Typography>
            )}
            {(item.sizeBytes !== undefined || item.outputBytes !== undefined) && (
                <Typography variant="caption" color="text.secondary">
                    {[
                        item.sizeBytes !== undefined && `MKV ${sizeText(item.sizeBytes)}`,
                        item.outputBytes !== undefined && `MP4 ${sizeText(item.outputBytes)}`,
                    ]
                        .filter(Boolean)
                        .join(" · ")}
                </Typography>
            )}
            {item.error && (
                <Typography variant="caption" color="error">
                    {item.error}
                </Typography>
            )}
            <Dialog open={confirmReplace} container={portalContainer.current} onClose={() => setConfirmReplace(false)}>
                <DialogTitle>Replace {item.file}?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        The file in the library and its subtitle files are moved to the trash folder and kept there for 30 days. The new file takes
                        their place.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmReplace(false)}>Cancel</Button>
                    <Button
                        onClick={() => {
                            setConfirmReplace(false);
                            run(() => sendReplaceItem(job.id, item.title));
                        }}
                    >
                        Replace
                    </Button>
                </DialogActions>
            </Dialog>
            <Dialog open={addEdition} container={portalContainer.current} onClose={() => setAddEdition(false)}>
                <DialogTitle>Add {item.file} as another edition</DialogTitle>
                <DialogContent>
                    <DialogContentText sx={{ mb: 2 }}>
                        The file in the library stays. The new file is filed next to it under this label.
                    </DialogContentText>
                    <Autocomplete
                        freeSolo
                        size="small"
                        options={EDITION_LABELS}
                        inputValue={edition}
                        onInputChange={(_event, next) => setEdition(next)}
                        slotProps={{ popper: { container: portalContainer.current } }}
                        renderInput={(params) => <TextField {...params} label="Edition" />}
                    />
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setAddEdition(false)}>Cancel</Button>
                    <Button
                        disabled={!edition.trim()}
                        onClick={() => {
                            setAddEdition(false);
                            run(() => sendAddEdition(job.id, item.title, edition.trim()));
                        }}
                    >
                        Add
                    </Button>
                </DialogActions>
            </Dialog>
            <Dialog open={confirmDiscard} container={portalContainer.current} onClose={() => setConfirmDiscard(false)}>
                <DialogTitle>Discard {itemTitle(job, item)}?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        The ripped file on the agent's computer is deleted too. To get this title back the disc has to be ripped again.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmDiscard(false)}>Cancel</Button>
                    <Button
                        color="error"
                        onClick={() => {
                            setConfirmDiscard(false);
                            run(() => sendDiscardItem(job.id, item.title));
                        }}
                    >
                        Discard
                    </Button>
                </DialogActions>
            </Dialog>
        </Stack>
    );
};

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
