import { Alert, Box, CircularProgress } from "@mui/material";
import React, { useMemo } from "react";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useRestoreScroll } from "../shared/useRestoreScroll";
import { useGetMovieItemsQuery } from "./movie.api";
import { MovieSectionCategory, moviePath } from "./movieSections";
import { isRecentlyAdded } from "./recentlyAdded";
import { BrowseEntry, PosterBrowser } from "./PosterBrowser";
import { TmdbAttribution } from "./TmdbAttribution";

/** The films of a category as a grid of posters, by title. */
export const MovieListPage: React.FC<{ category: MovieSectionCategory }> = ({ category }) => {
    const { data: items, isError } = useGetMovieItemsQuery(category);
    const entries = useMemo<BrowseEntry[]>(
        () => (items ?? []).map((item) => ({ key: item.id, name: item.title, item, addedAt: item.addedAt, to: moviePath(category, item.id), isNew: isRecentlyAdded(item) })),
        [items, category],
    );
    useRestoreScroll(items !== undefined);

    if (isError) return <Alert severity="error">The films could not be read.</Alert>;
    if (!items) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <PosterBrowser entries={entries} noun={{ one: "film", many: "films" }} storageKey={`vid.browse.${category}`} />
            <TmdbAttribution />
        </Box>
    );
};
