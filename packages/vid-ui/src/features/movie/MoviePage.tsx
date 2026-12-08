import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import MovieIcon from "@mui/icons-material/Movie";
import { Alert, Box, Button, CircularProgress, MenuItem, Select, Stack, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { rejectionText } from "../../api/errorText";
import { CastPicker } from "../cast/CastPicker";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { SubtitleBlock } from "../subtitle/SubtitleBlock";
import { SubtitleDownloadNotice } from "../subtitle/SubtitleDownloadNotice";
import { SubtitleSyncButton } from "../subtitle/SubtitleSyncButton";
import { EditionDelete } from "./EditionDelete";
import { FilmPlayer } from "./FilmPlayer";
import { MatchPicker } from "./MatchPicker";
import { detailFacts, MovieDetailsBlock, Tagline } from "./MovieDetailsBlock";
import { useGetMovieItemQuery, useGetMovieItemsQuery, useSetMovieMatchMutation } from "./movie.api";
import { formatRating, formatRuntime, formatTracks } from "./movieFormat";
import { MovieSectionCategory } from "./movieSections";
import { posterUrl } from "./movieUrls";
import { TmdbAttribution } from "./TmdbAttribution";
import { TmdbMenu } from "./TmdbMenu";

const POSTER_WIDTH = 280;

/** A film: its poster, what TMDB says about it, and the ways to fetch that again or pick another entry. */
export const MoviePage: React.FC<{ category: MovieSectionCategory }> = ({ category }) => {
    const { id = "" } = useParams();
    const { data: items } = useGetMovieItemsQuery(category);
    const [setMatch, { isLoading: refreshing, error }] = useSetMovieMatchMutation();
    const [picking, setPicking] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const portalContainer = usePortalContainerRef();
    // The player opens when Play is pressed, and the link to the stream is made then.
    const [watching, setWatching] = useState(false);
    const video = useRef<HTMLVideoElement>(null);
    // The edition that is picked, null for the default one. The page shows the default; the edition is what plays.
    const [editionId, setEditionId] = useState<string | null>(null);
    useEffect(() => {
        setWatching(false);
        setEditionId(null);
    }, [id]);
    const item = items?.find((i) => i.id === id);
    const { data: other } = useGetMovieItemQuery(editionId ?? "", { skip: editionId === null || editionId === id });

    if (!items) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;
    if (!item) return <Alert severity="warning">There is no such film.</Alert>;
    const edition = editionId !== null && editionId !== id && other?.id === editionId ? other : item;
    const rating = formatRating(item.rating);
    const { tmdbId, tmdbKind } = item;
    const pick = (next: string | null) => {
        if (!next || next === (editionId ?? id)) return;
        setWatching(false);
        setEditionId(next);
    };

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <SubtitleDownloadNotice items={[item.id, ...(item.editions ?? []).map((e) => e.id)]} />
            {watching && <FilmPlayer key={edition.id} ref={video} item={edition} />}
            <Stack direction={{ xs: "column", sm: "row" }} gap={3} alignItems={{ xs: "center", sm: "flex-start" }}>
                <Box
                    sx={{
                        width: { xs: "60%", sm: POSTER_WIDTH },
                        flexShrink: 0,
                        aspectRatio: "2 / 3",
                        bgcolor: "action.hover",
                        borderRadius: 1,
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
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
                </Box>
                <Box sx={{ minWidth: 0, flex: 1, width: { xs: "100%", sm: "auto" } }}>
                    <Typography variant="h5">{item.title}</Typography>
                    {item.editions && (
                        <Typography color="text.secondary">
                            {item.editions.find((e) => e.id === edition.id)?.label ?? item.editions[0].label}
                        </Typography>
                    )}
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
                        {item.editions && (
                            <Select
                                size="small"
                                value={edition.id}
                                onChange={(e) => pick(e.target.value)}
                                aria-label="Edition"
                                MenuProps={{ container: () => portalContainer.current }}
                                sx={{
                                    minWidth: 0,
                                    "&&": { flexShrink: 1 },
                                    "& .MuiSelect-select": { overflow: "hidden", textOverflow: "ellipsis" },
                                }}
                            >
                                {item.editions.map((e) => (
                                    <MenuItem key={e.id} value={e.id}>
                                        {e.label}
                                    </MenuItem>
                                ))}
                            </Select>
                        )}
                        {(tmdbId !== null || item.editions) && (
                            <TmdbMenu
                                refreshing={refreshing}
                                onRefresh={
                                    tmdbId !== null ? () => void setMatch({ id: item.id, tmdbId, kind: tmdbKind ?? undefined }) : undefined
                                }
                                onChange={tmdbId !== null ? () => setPicking(true) : undefined}
                                onDeleteEdition={item.editions ? () => setDeleting(true) : undefined}
                            />
                        )}
                    </Stack>
                    <Tagline details={item.details} />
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
