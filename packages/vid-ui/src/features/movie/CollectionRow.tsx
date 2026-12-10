import { Box, Link as MuiLink, Typography } from "@mui/material";
import { MovieItem } from "@vid/common";
import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { byYear } from "./collections";
import { useGetMovieItemsQuery } from "./movie.api";
import { MovieTile } from "./MovieTile";
import { moviePath, MovieSectionCategory, MOVIE_SECTION_PATHS } from "./movieSections";

const isSection = (item: MovieItem): item is MovieItem & { category: MovieSectionCategory } => item.category !== "tv";

/** "Part of <collection>" with the owned films of it, in Movies and Kids both. Nothing when the film is the only one owned. */
export const CollectionRow: React.FC<{ item: MovieItem; category: MovieSectionCategory }> = ({ item, category }) => {
    const { data: all } = useGetMovieItemsQuery(undefined);
    const collection = item.details?.collection;
    const films = useMemo(
        () => (collection ? (all ?? []).filter((f) => isSection(f) && f.details?.collection?.id === collection.id).sort(byYear) : []),
        [all, collection],
    );
    if (!collection || films.length < 2) return null;
    return (
        <Box sx={{ mt: 3 }}>
            <Typography variant="subtitle1" sx={{ mb: 1 }}>
                Part of{" "}
                <MuiLink component={Link} to={`${MOVIE_SECTION_PATHS[category]}?collection=${collection.id}`} underline="hover">
                    {collection.name}
                </MuiLink>
            </Typography>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
                {films.map((film) => (
                    <MovieTile key={film.id} item={film} to={moviePath(film.category as MovieSectionCategory, film.id)} />
                ))}
            </Box>
        </Box>
    );
};
