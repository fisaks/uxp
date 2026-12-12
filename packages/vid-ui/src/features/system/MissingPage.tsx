import { Alert, Box, CircularProgress, Typography } from "@mui/material";
import { HomeVideoClip, MovieItem } from "@vid/common";
import React from "react";
import { Link, useParams } from "react-router-dom";
import { ClipTile } from "../home-video/ClipTile";
import { isUnlabelled } from "../home-video/clipFormat";
import { useGetClipsQuery } from "../home-video/home-video.api";
import { useGetMovieItemsQuery } from "../movie/movie.api";
import { movieName } from "../movie/movieFormat";
import { moviePath, MovieSectionCategory, seriesPath } from "../movie/movieSections";
import { MovieTile } from "../movie/MovieTile";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { SYSTEM_PATH } from "../../menu";

export type MissingKind = "no-tmdb" | "no-poster" | "unlabelled";

const KINDS: Record<MissingKind, { title: string; movie?: (item: MovieItem) => boolean; clip?: (clip: HomeVideoClip) => boolean }> = {
    "no-tmdb": { title: "Films and episodes without a TMDB match", movie: (item) => item.tmdbId === null },
    "no-poster": { title: "Films and episodes without a poster", movie: (item) => !item.hasPoster },
    unlabelled: { title: "Home videos without a label", clip: isUnlabelled },
};

export const missingPath = (kind: MissingKind) => `${SYSTEM_PATH}/missing/${kind}`;

const GRID = "repeat(auto-fill, minmax(150px, 1fr))";
const CLIP_GRID = "repeat(auto-fill, minmax(200px, 1fr))";

/** The films, episodes or home videos that the System page counts under "Needs a look", with a link to each. */
export const MissingPage: React.FC = () => {
    const { kind } = useParams();
    const spec = KINDS[kind as MissingKind];
    const { data: items } = useGetMovieItemsQuery(undefined, { skip: !spec?.movie });
    const { data: clips } = useGetClipsQuery(undefined, { skip: !spec?.clip });
    const movies = spec?.movie && items?.filter(spec.movie).sort((a, b) => movieName(a).localeCompare(movieName(b)));
    const found = spec?.clip && clips?.filter(spec.clip);

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            {!spec && <Alert severity="warning">Nothing is listed here. <Link to={SYSTEM_PATH}>Back to System</Link></Alert>}
            {spec && (
                <>
                    <Typography variant="h5" sx={{ mb: 1 }}>
                        {spec.title}
                    </Typography>
                    {!movies && !found && <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />}
                    {(movies ?? found)?.length === 0 && <Typography color="text.secondary">None.</Typography>}
                    {movies && (
                        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: GRID }}>
                            {movies.map((item) => (
                                <MovieTile
                                    key={item.id}
                                    item={item}
                                    to={item.category === "tv" ? seriesPath(item.series ?? "") : moviePath(item.category as MovieSectionCategory, item.id)}
                                    title={movieName(item)}
                                />
                            ))}
                        </Box>
                    )}
                    {found && (
                        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: CLIP_GRID }}>
                            {found.map((clip) => (
                                <ClipTile key={clip.id} clip={clip} />
                            ))}
                        </Box>
                    )}
                </>
            )}
        </Box>
    );
};
