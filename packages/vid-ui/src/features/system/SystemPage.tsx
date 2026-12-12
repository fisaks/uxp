import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, LinearProgress, List, ListItem, ListItemText, Paper, Typography } from "@mui/material";
import { selectCurrentUser, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { errorText } from "../../api/errorText";
import { useAppSelector } from "../../hooks";
import { COPIES_PATH, RIP_PATH, SUBTITLES_PATH } from "../../menu";
import { selectActiveMovieCopies, selectFailedMovieCopies } from "../movie/movieCopySelectors";
import { ScanLibrary } from "../home/ScanLibrary";
import { isUnlabelled } from "../home-video/clipFormat";
import { useGetClipsQuery } from "../home-video/home-video.api";
import { useGetMovieItemsQuery } from "../movie/movie.api";
import { selectAgents } from "../rip/ripSelectors";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { selectSubtitleDownloads } from "../subtitle/subtitleSelectors";
import { missingPath } from "./MissingPage";
import { SYSTEM_POLL_MS, useClearAudioCacheMutation, useEmptyTrashMutation, useGetSystemQuery } from "./system.api";
import { bytesText, DISK_NAMES, diskLevel } from "./systemFormat";

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
    <Paper variant="outlined" sx={{ p: 2, mb: 1.5 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 0.5 }}>
            {title}
        </Typography>
        {children}
    </Paper>
);

const Row: React.FC<{ label: string; value: React.ReactNode; to?: string }> = ({ label, value, to }) => (
    <ListItem disableGutters divider>
        <ListItemText primary={label} slotProps={{ primary: { component: to ? Link : "span", ...(to && { to }), color: "inherit" } }} />
        <Typography color="text.secondary" component="div" sx={{ textAlign: "right" }}>
            {value}
        </Typography>
    </ListItem>
);

const okChip = (ok: boolean, yes = "OK", no = "Missing") => <Chip size="small" color={ok ? "success" : "error"} label={ok ? yes : no} />;

/** What the server says about its disks, tools and library, with a summary of the work in the background. */
export const SystemPage: React.FC = () => {
    const { data: system, error, isLoading } = useGetSystemQuery(undefined, { pollingInterval: SYSTEM_POLL_MS });
    const [emptyTrash, { isLoading: emptying, error: emptyError }] = useEmptyTrashMutation();
    const [clearAudioCache, { isLoading: clearing, error: clearError }] = useClearAudioCacheMutation();
    const [confirmClear, setConfirmClear] = useState(false);
    const portalContainer = usePortalContainerRef();
    const [confirmEmpty, setConfirmEmpty] = useState(false);
    const user = useAppSelector(selectCurrentUser);
    const isAdmin = user?.roles.includes("admin") ?? false;
    const activeCopies = useAppSelector(selectActiveMovieCopies);
    const failedCopies = useAppSelector(selectFailedMovieCopies);
    const subtitles = useAppSelector(selectSubtitleDownloads);
    const agents = useAppSelector(selectAgents);
    const { data: items } = useGetMovieItemsQuery(undefined);
    const { data: clips } = useGetClipsQuery();
    const noMatch = items?.filter((i) => i.tmdbId === null).length ?? 0;
    const noPoster = items?.filter((i) => !i.hasPoster).length ?? 0;
    const unlabelled = clips?.filter(isUnlabelled).length ?? 0;

    const subtitleWaiting = subtitles?.downloads.filter((d) => ["queued", "searching", "downloading", "waiting-for-quota"].includes(d.state)).length ?? 0;
    const subtitleAttention = subtitles?.downloads.filter((d) => d.state === "needs-attention" || d.state === "failed").length ?? 0;
    const agentsOnline = agents?.filter((a) => a.status === "accepted" && a.online).length ?? 0;
    const agentsTotal = agents?.filter((a) => a.status === "accepted").length ?? 0;

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Typography variant="h5" sx={{ mb: 1 }}>
                System
            </Typography>
            {isLoading && <LinearProgress />}
            {error && <Alert severity="error">{errorText(error)}</Alert>}
            {system && (
                <>
                    <Section title="Disks">
                        {system.disks.map((disk) => {
                            const level = diskLevel(disk);
                            const color = level === "ok" ? "primary" : level === "warn" ? "warning" : "error";
                            const usedShare = disk.totalBytes > 0 ? (1 - disk.freeBytes / disk.totalBytes) * 100 : 0;
                            return (
                                <Box key={disk.id} sx={{ mb: 1 }}>
                                    <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}>
                                        <Typography>{DISK_NAMES[disk.id]}</Typography>
                                        <Typography color={level === "ok" ? "text.secondary" : `${color}.main`}>
                                            {disk.available ? `${bytesText(disk.freeBytes)} free of ${bytesText(disk.totalBytes)}` : "Cannot be read"}
                                        </Typography>
                                    </Box>
                                    <LinearProgress variant="determinate" value={usedShare} color={color} />
                                </Box>
                            );
                        })}
                        <List disablePadding>
                            <Row
                                label="Audio copies"
                                to={COPIES_PATH}
                                value={
                                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                        {bytesText(system.audioCache.usedBytes)} of {bytesText(system.audioCache.limitBytes)}
                                        {isAdmin && system.audioCache.usedBytes > 0 && (
                                            <Button size="small" color="inherit" disabled={clearing} onClick={() => setConfirmClear(true)}>
                                                Clear
                                            </Button>
                                        )}
                                    </Box>
                                }
                            />
                            <Row
                                label="Trash"
                                value={
                                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                        {bytesText(system.trashBytes)}
                                        {isAdmin && system.trashBytes > 0 && (
                                            <Button size="small" color="inherit" disabled={emptying} onClick={() => setConfirmEmpty(true)}>
                                                Empty
                                            </Button>
                                        )}
                                    </Box>
                                }
                            />
                        </List>
                        {(emptyError || clearError) && <Alert severity="error">{errorText(emptyError ?? clearError)}</Alert>}
                    </Section>
                    <Section title="Library">
                        <List disablePadding>
                            <Row label="Movies" value={system.library.movies} />
                            <Row label="Kids" value={system.library.kids} />
                            <Row label="TV episodes" value={system.library.tv} />
                            <Row label="Home videos" value={system.library.homeVideos} />
                        </List>
                    </Section>
                    <Section title="Needs a look">
                        <List disablePadding>
                            <Row label="Films and episodes without a TMDB match" to={missingPath("no-tmdb")} value={items ? noMatch : "-"} />
                            <Row label="Films and episodes without a poster" to={missingPath("no-poster")} value={items ? noPoster : "-"} />
                            <Row label="Home videos without a label" to={missingPath("unlabelled")} value={clips ? unlabelled : "-"} />
                        </List>
                    </Section>
                    <Section title="Tools">
                        <List disablePadding>
                            <Row label="ffmpeg" value={okChip(system.ffmpegAvailable)} />
                            <Row label="ffprobe" value={okChip(system.ffprobeAvailable)} />
                            <Row label="Search" value={okChip(system.searchAvailable, "On", "Off")} />
                            <Row label="TMDB" value={okChip(system.tmdbConfigured, "Set up", "Not set up")} />
                            <Row label="Running since" value={new Date(system.startedAt).toLocaleString()} />
                        </List>
                    </Section>
                </>
            )}
            <Dialog open={confirmEmpty} container={portalContainer.current} onClose={() => setConfirmEmpty(false)}>
                <DialogTitle>Empty the trash?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {system ? bytesText(system.trashBytes) : "The trash"} of deleted and replaced files will be removed for good. This cannot be undone.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button color="inherit" onClick={() => setConfirmEmpty(false)}>
                        Cancel
                    </Button>
                    <Button
                        color="error"
                        onClick={() => {
                            setConfirmEmpty(false);
                            void emptyTrash();
                        }}
                    >
                        Delete
                    </Button>
                </DialogActions>
            </Dialog>
            <Dialog open={confirmClear} container={portalContainer.current} onClose={() => setConfirmClear(false)}>
                <DialogTitle>Clear the audio copies?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        The copies with another audio track are removed, except those being made or played now. A film that is played with that track again waits while its copy is made again.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button color="inherit" onClick={() => setConfirmClear(false)}>
                        Cancel
                    </Button>
                    <Button
                        color="error"
                        onClick={() => {
                            setConfirmClear(false);
                            void clearAudioCache();
                        }}
                    >
                        Clear
                    </Button>
                </DialogActions>
            </Dialog>
            <Section title="Background work">
                <List disablePadding>
                    <Row
                        label="Preparing audio"
                        to={COPIES_PATH}
                        value={`${activeCopies.length} active${failedCopies.length ? ` · ${failedCopies.length} failed` : ""}`}
                    />
                    {subtitles?.enabled && (
                        <Row
                            label="Subtitle downloads"
                            to={SUBTITLES_PATH}
                            value={`${subtitleWaiting} waiting${subtitleAttention ? ` · ${subtitleAttention} need a look` : ""}`}
                        />
                    )}
                    {subtitles?.enabled && <Row label="Subtitle downloads left today" value={subtitles.remaining ?? "-"} />}
                    <Row label="Rip agents" to={RIP_PATH} value={agents ? `${agentsOnline} of ${agentsTotal} online` : "-"} />
                </List>
            </Section>
            <ScanLibrary />
        </Box>
    );
};
