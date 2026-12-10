import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import MovieIcon from "@mui/icons-material/Movie";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import {
    Alert,
    Box,
    Button,
    CircularProgress,
    IconButton,
    List,
    ListItem,
    ListItemText,
    MenuItem,
    Select,
    Stack,
    Typography,
} from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { MovieItem } from "@vid/common";
import { rejectionText } from "../../api/errorText";
import { CastPicker } from "../cast/CastPicker";
import { PlayAllButton } from "../cast/PlayAllButton";
import { SubtitleBlock } from "../subtitle/SubtitleBlock";
import { SubtitleSyncButton } from "../subtitle/SubtitleSyncButton";
import { SeriesSubtitleButton } from "../subtitle/SeriesSubtitleButton";
import { SubtitleDownloadNotice } from "../subtitle/SubtitleDownloadNotice";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useRestoreScroll } from "../shared/useRestoreScroll";
import { FilmPlayer } from "./FilmPlayer";
import { MatchPicker } from "./MatchPicker";
import { detailFacts, MovieDetailsBlock, Tagline } from "./MovieDetailsBlock";
import { useGetMovieItemsQuery, useSetMovieMatchMutation } from "./movie.api";
import { formatRating, formatRuntime } from "./movieFormat";
import { ContinueButton } from "../resume/ContinueButton";
import { episodesFrom, seriesTarget } from "../resume/continueTarget";
import { useGetResumeStateQuery, useRemoveResumeMutation, useSetSeriesAutoplayMutation } from "../resume/resume.api";
import { NewBadge } from "./NewBadge";
import { posterUrl } from "./movieUrls";
import { isRecentlyAdded } from "./recentlyAdded";
import { formatSeriesTracks, groupSeries, missingTracks } from "./series";
import { TmdbAttribution } from "./TmdbAttribution";
import { MovieMenu } from "./MovieMenu";

const POSTER_WIDTH = 280;

/** `S2E4`, with the part that is not known left out. */
const episodeCode = ({ season, episode }: MovieItem) => `${season === null ? "" : `S${season}`}${episode === null ? "" : `E${episode}`}`;

const seasonLabel = (season: number) => (season === 0 ? "Specials" : `Season ${season}`);

/** A series: its poster and what TMDB says about it, and its episodes by season, each to play here or on a Chromecast. */
export const SeriesPage: React.FC = () => {
    const { name = "" } = useParams();
    const { data: items } = useGetMovieItemsQuery("tv");
    useRestoreScroll(items !== undefined);
    const [setMatch, { isLoading: refreshing, error }] = useSetMovieMatchMutation();
    const [picking, setPicking] = useState(false);
    // The episode in the player of the page.
    const [watchingId, setWatchingId] = useState<string>();
    // Where the player starts when the episode opens from Continue, for that episode.
    const [startAt, setStartAt] = useState<{ id: string; positionSec: number }>();
    const { data: resume } = useGetResumeStateQuery(undefined, { refetchOnMountOrArgChange: true });
    const [setSeriesAutoplay] = useSetSeriesAutoplayMutation();
    const [removeResume] = useRemoveResumeMutation();
    const video = useRef<HTMLVideoElement>(null);
    // The season on show, by its index in the seasons of the series.
    const [seasonIndex, setSeasonIndex] = useState(0);
    const portalContainer = usePortalContainerRef();
    const series = useMemo(() => groupSeries(items ?? []).find((s) => s.name === name), [items, name]);

    if (!items) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;
    if (!series) return <Alert severity="warning">There is no such series.</Alert>;
    // The episodes share the entry of the series, so the first one stands for it.
    const first = series.episodes[0];
    const { tmdbId, tmdbKind } = first;
    const rating = formatRating(first.rating);
    const watching = series.episodes.find((e) => e.id === watchingId);
    const lastSeasonIndex = series.seasons.length - 1;
    const shownIndex = Math.min(seasonIndex, lastSeasonIndex);
    const shown = series.seasons[shownIndex];
    const autoplay = resume?.seriesAutoplay[series.name] ?? resume?.autoplayNext ?? true;
    // With autoplay on, the episode that is open goes on with the next one (specials are left out unless it is a special).
    const nextEpisode = autoplay && watching ? episodesFrom(series, watching.id)[1] : undefined;
    const target = resume && seriesTarget(resume, series);
    const targetEpisode = series.episodes.find((e) => e.id === target?.clipIds[0]);

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <SubtitleDownloadNotice items={series.episodes.map((e) => e.id)} />
            {watching && (
                <FilmPlayer
                    ref={video}
                    item={watching}
                    startAt={startAt?.id === watching.id ? startAt.positionSec : undefined}
                    next={
                        nextEpisode && {
                            label: `${episodeCode(nextEpisode)} ${nextEpisode.title}`,
                            onPlay: () => setWatchingId(nextEpisode.id),
                        }
                    }
                />
            )}
            <Stack direction={{ xs: "column", sm: "row" }} gap={3} alignItems={{ xs: "center", sm: "flex-start" }}>
                <Box sx={{ width: { xs: "60%", sm: POSTER_WIDTH }, flexShrink: 0 }}>
                    <Box
                        sx={{
                            position: "relative",
                            width: "100%",
                            aspectRatio: "2 / 3",
                            bgcolor: "action.hover",
                            borderRadius: 1,
                            overflow: "hidden",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            mb: 1,
                        }}
                    >
                        {first.hasPoster ? (
                            <Box
                                component="img"
                                src={posterUrl(first.id)}
                                alt=""
                                sx={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
                            />
                        ) : (
                            <MovieIcon color="disabled" sx={{ fontSize: 64 }} />
                        )}
                        {series.episodes.some((e) => isRecentlyAdded(e)) && <NewBadge />}
                    </Box>
                    <Tagline details={first.details} sx={{ display: { xs: "none", sm: "block" } }} />
                </Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography variant="h5">{series.name}</Typography>
                    <Typography color="text.secondary" sx={{ mb: 2 }}>
                        {[
                            `${series.seasons.length} ${series.seasons.length === 1 ? "season" : "seasons"}`,
                            `${series.episodes.length} ${series.episodes.length === 1 ? "episode" : "episodes"}`,
                            ...(first.details ? detailFacts(first.details) : []),
                            rating && `★ ${rating}`,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    </Typography>
                    <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
                        <Typography color="text.secondary">{formatSeriesTracks(series)}</Typography>
                        <SeriesSubtitleButton
                            scopes={[
                                ...series.seasons.map((x) => ({ label: seasonLabel(x.season), episodes: x.episodes })),
                                ...(series.seasons.length > 1 ? [{ label: "the whole series", episodes: series.episodes }] : []),
                            ]}
                            initialScope={shownIndex}
                        />
                    </Stack>
                    <Tagline details={first.details} sx={{ display: { xs: "block", sm: "none" }, mb: 2 }} />
                    <Stack direction="row" gap={1} alignItems="center" sx={{ mb: 2, flexWrap: "nowrap", overflow: "hidden" }}>
                        {target && targetEpisode && (
                            <ContinueButton
                                target={target}
                                label={`Continue ${episodeCode(targetEpisode)}`}
                                onInline={({ clipIds, positionSec }) => {
                                    // The episode that is open seeks; otherwise the player of the episode opens at the position.
                                    if (clipIds[0] === watchingId && video.current) {
                                        video.current.currentTime = positionSec;
                                        void video.current.play().catch(() => undefined);
                                    } else {
                                        setStartAt({ id: clipIds[0], positionSec });
                                        setWatchingId(clipIds[0]);
                                    }
                                }}
                            />
                        )}
                        <PlayAllButton clipIds={series.episodes.map((e) => e.id)} label="Play all" />
                        <MovieMenu
                            refreshing={refreshing}
                            onRefresh={
                                tmdbId === null ? undefined : () => void setMatch({ id: first.id, tmdbId, kind: tmdbKind ?? undefined })
                            }
                            onChange={tmdbId === null ? undefined : () => setPicking(true)}
                            onRemoveContinue={target ? () => void removeResume(first.id) : undefined}
                            autoplay={{
                                value: autoplay,
                                onChange: (value) => void setSeriesAutoplay({ series: series.name, autoplay: value === (resume?.autoplayNext ?? true) ? null : value }),
                            }}
                        />
                    </Stack>
                    {first.overview && <Typography sx={{ mb: 2 }}>{first.overview}</Typography>}
                    {first.details && <MovieDetailsBlock details={first.details} />}
                    {!tmdbId && (
                        <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{ mb: 2 }}>
                            <Typography color="text.secondary">No TMDB entry is picked for this series.</Typography>
                            <Button variant="outlined" size="small" onClick={() => setPicking(true)}>
                                Pick TMDB entry
                            </Button>
                        </Stack>
                    )}
                    {error && (
                        <Alert severity="error" sx={{ mb: 2 }}>
                            {rejectionText({ error })}
                        </Alert>
                    )}
                </Box>
            </Stack>
            <Box sx={{ mt: 3 }}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
                    {lastSeasonIndex === 0 ? (
                        <Typography variant="h6">{seasonLabel(shown.season)}</Typography>
                    ) : (
                        <Stack direction="row" alignItems="center">
                            <IconButton
                                aria-label="Previous season"
                                disabled={shownIndex === 0}
                                onClick={() => setSeasonIndex(shownIndex - 1)}
                            >
                                <ChevronLeftIcon />
                            </IconButton>
                            <Select
                                size="small"
                                value={shownIndex}
                                onChange={(e) => setSeasonIndex(Number(e.target.value))}
                                MenuProps={{ container: portalContainer.current }}
                            >
                                {series.seasons.map(({ season }, i) => (
                                    <MenuItem key={season} value={i}>
                                        {seasonLabel(season)}
                                    </MenuItem>
                                ))}
                            </Select>
                            <IconButton
                                aria-label="Next season"
                                disabled={shownIndex === lastSeasonIndex}
                                onClick={() => setSeasonIndex(shownIndex + 1)}
                            >
                                <ChevronRightIcon />
                            </IconButton>
                        </Stack>
                    )}
                    <PlayAllButton clipIds={shown.episodes.map((e) => e.id)} label="Play season" />
                </Stack>
                <List disablePadding>
                    {shown.episodes.map((e) => (
                        <ListItem
                            key={e.id}
                            disableGutters
                            divider
                            secondaryAction={
                                <Stack direction="row" alignItems="center">
                                    <SubtitleBlock item={e} />
                                    <SubtitleSyncButton item={e} />
                                    <CastPicker
                                        clipId={e.id}
                                        queue={autoplay ? episodesFrom(series, e.id).map((x) => x.id) : undefined}
                                        getPosition={() => (e.id === watchingId ? (video.current?.currentTime ?? 0) : 0)}
                                        onCasting={() => {
                                            if (e.id === watchingId) video.current?.pause();
                                        }}
                                        onHandBack={(positionSec) => {
                                            setWatchingId(e.id);
                                            // The player of the episode is made after this, so it starts at the position when it is ready.
                                            window.setTimeout(() => {
                                                if (!video.current) return;
                                                video.current.currentTime = positionSec;
                                                void video.current.play().catch(() => undefined);
                                            }, 500);
                                        }}
                                    />
                                </Stack>
                            }
                        >
                            <IconButton aria-label={`Play ${e.title}`} onClick={() => setWatchingId(e.id)} sx={{ mr: 1 }}>
                                <PlayArrowIcon color={e.id === watchingId ? "primary" : undefined} />
                            </IconButton>
                            <ListItemText
                                primary={`${e.episode ?? ""}${e.episode === null ? "" : ". "}${e.title}${isRecentlyAdded(e) ? " · NEW" : ""}`}
                                secondary={[formatRuntime(e.durationSeconds), missingTracks(series, e)].filter(Boolean).join(" · ")}
                            />
                        </ListItem>
                    ))}
                </List>
            </Box>
            <TmdbAttribution />
            {picking && <MatchPicker item={{ ...first, title: series.name }} onClose={() => setPicking(false)} />}
        </Box>
    );
};
