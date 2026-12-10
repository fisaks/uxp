import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import MovieIcon from "@mui/icons-material/Movie";
import { Alert, Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import React, { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { rejectionText } from "../../api/errorText";
import { CastPicker } from "../cast/CastPicker";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useRestoreScroll } from "../shared/useRestoreScroll";
import { SubtitleBlock } from "../subtitle/SubtitleBlock";
import { SubtitleDownloadNotice } from "../subtitle/SubtitleDownloadNotice";
import { SubtitleSyncButton } from "../subtitle/SubtitleSyncButton";
import { CollectionRow } from "./CollectionRow";
import { EditionDelete } from "./EditionDelete";
import { EditionPicker } from "./EditionPicker";
import { FilmPlayer } from "./FilmPlayer";
import { MatchPicker } from "./MatchPicker";
import { detailFacts, MovieDetailsBlock, Tagline } from "./MovieDetailsBlock";
import { useGetMovieItemQuery, useGetMovieItemsQuery, useSetMovieMatchMutation } from "./movie.api";
import { formatRating, formatRuntime, formatTracks } from "./movieFormat";
import { MovieSectionCategory } from "./movieSections";
import { ContinueButton } from "../resume/ContinueButton";
import { itemTarget } from "../resume/continueTarget";
import { useGetResumeStateQuery, useRemoveResumeMutation } from "../resume/resume.api";
import { NewBadge } from "./NewBadge";
import { posterUrl } from "./movieUrls";
import { isRecentlyAdded } from "./recentlyAdded";
import { TmdbAttribution } from "./TmdbAttribution";
import { MovieMenu } from "./MovieMenu";
import { PrepareAudioDialog } from "./PrepareAudioDialog";

const POSTER_WIDTH = 280;

/** A film: its poster, what TMDB says about it, and the ways to fetch that again or pick another entry. */
export const MoviePage: React.FC<{ category: MovieSectionCategory }> = ({ category }) => {
    const { id = "" } = useParams();
    // A link can open the film on one of its editions.
    const [searchParams] = useSearchParams();
    const linkedEdition = searchParams.get("edition");
    const { data: items } = useGetMovieItemsQuery(category);
    useRestoreScroll(items !== undefined);
    const [setMatch, { isLoading: refreshing, error }] = useSetMovieMatchMutation();
    const [picking, setPicking] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [preparing, setPreparing] = useState(false);
    // The player opens when Play is pressed, and the link to the stream is made then.
    const [watching, setWatching] = useState(false);
    const video = useRef<HTMLVideoElement>(null);
    // The edition that is picked, null for the default one. The page shows the default; the edition is what plays.
    const [editionId, setEditionId] = useState<string | null>(null);
    useEffect(() => {
        setWatching(false);
        setEditionId(linkedEdition);
        setStartAt(undefined);
    }, [id, linkedEdition]);
    const item = items?.find((i) => i.id === id);
    // Where the player of the page starts when it opens from Continue.
    const [startAt, setStartAt] = useState<number>();
    const { data: resume } = useGetResumeStateQuery(undefined, { refetchOnMountOrArgChange: true });
    const [removeResume] = useRemoveResumeMutation();
    const { data: other } = useGetMovieItemQuery(editionId ?? "", { skip: editionId === null || editionId === id });

    if (!items) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;
    if (!item) return <Alert severity="warning">There is no such film.</Alert>;
    const edition = editionId !== null && editionId !== id && other?.id === editionId ? other : item;
    const rating = formatRating(item.rating);
    const { tmdbId, tmdbKind } = item;
    const target = resume && itemTarget(resume, edition.id);
    const pick = (next: string | null) => {
        if (!next || next === (editionId ?? id)) return;
        setWatching(false);
        setStartAt(undefined);
        setEditionId(next);
    };

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <SubtitleDownloadNotice items={[item.id, ...(item.editions ?? []).map((e) => e.id)]} />
            {watching && <FilmPlayer key={edition.id} ref={video} item={edition} startAt={startAt} />}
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
                        {item.hasPoster ? (
                            <Box
                                component="img"
                                src={posterUrl(item.id)}
                                alt=""
                                sx={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
                            />
                        ) : (
                            <MovieIcon color="disabled" sx={{ fontSize: 64 }} />
                        )}
                        {isRecentlyAdded(item) && <NewBadge />}
                    </Box>
                    <Tagline details={item.details} sx={{ display: { xs: "none", sm: "block" } }} />
                </Box>
                <Box sx={{ minWidth: 0, flex: 1, width: { xs: "100%", sm: "auto" } }}>
                    <Typography variant="h5">{item.title}</Typography>
                    {item.editions && <EditionPicker editions={item.editions} selectedId={edition.id} onPick={pick} />}
                    <Typography color="text.secondary" sx={{ mb: 0.5 }}>
                        {[
                            item.year,
                            ...(item.details ? detailFacts(item.details) : []),
                            formatRuntime(edition.durationSeconds),
                            rating && `★ ${rating}`,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    </Typography>
                    <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
                        <Typography variant="body2" color="text.secondary">
                            {formatTracks(edition)}
                        </Typography>
                        <SubtitleBlock item={edition} />
                        <SubtitleSyncButton item={edition} />
                    </Stack>
                    <Tagline details={item.details} sx={{ display: { xs: "block", sm: "none" }, mb: 2 }} />
                    <Stack
                        direction="row"
                        gap={1}
                        alignItems="center"
                        sx={{ mb: 2, flexWrap: "nowrap", overflow: "hidden", "& > *": { flexShrink: 0 } }}
                    >
                        {!watching && (
                            <Button variant="contained" startIcon={<PlayArrowIcon />} onClick={() => setWatching(true)}>
                                Play
                            </Button>
                        )}
                        {target && (
                            <ContinueButton
                                target={target}
                                onInline={({ positionSec }) => {
                                    // A player that is open seeks; otherwise it opens at the position.
                                    if (watching && video.current) {
                                        video.current.currentTime = positionSec;
                                        void video.current.play().catch(() => undefined);
                                    } else {
                                        setStartAt(positionSec);
                                        setWatching(true);
                                    }
                                }}
                            />
                        )}
                        <CastPicker
                            clipId={edition.id}
                            getPosition={() => video.current?.currentTime ?? 0}
                            onCasting={() => video.current?.pause()}
                            onHandBack={(positionSec) => {
                                if (!video.current) return;
                                video.current.currentTime = positionSec;
                                void video.current.play().catch(() => undefined);
                            }}
                        />
                        <MovieMenu
                            refreshing={refreshing}
                            onRefresh={
                                tmdbId !== null ? () => void setMatch({ id: item.id, tmdbId, kind: tmdbKind ?? undefined }) : undefined
                            }
                            onChange={tmdbId !== null ? () => setPicking(true) : undefined}
                            onRemoveContinue={target ? () => void removeResume(edition.id) : undefined}
                            onPrepareAudio={() => setPreparing(true)}
                            onDeleteEdition={item.editions ? () => setDeleting(true) : undefined}
                        />
                    </Stack>
                    {item.overview && <Typography sx={{ mb: 2 }}>{item.overview}</Typography>}
                    {item.details && <MovieDetailsBlock details={item.details} />}
                    {!tmdbId && (
                        <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center" sx={{ mb: 2 }}>
                            <Typography color="text.secondary">No TMDB entry is picked for this film.</Typography>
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
            <CollectionRow item={item} category={category} />
            <PrepareAudioDialog item={edition} open={preparing} onClose={() => setPreparing(false)} />
            {item.editions && (
                <EditionDelete
                    edition={item.editions.find((e) => e.id === edition.id) ?? item.editions[0]}
                    isDefault={edition.id === item.id}
                    category={category}
                    open={deleting}
                    onClose={() => setDeleting(false)}
                    onDeleted={() => pick(item.id)}
                />
            )}
            <TmdbAttribution />
            {picking && <MatchPicker item={item} onClose={() => setPicking(false)} />}
        </Box>
    );
};
