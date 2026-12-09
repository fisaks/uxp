import { Alert, Box, CircularProgress } from "@mui/material";
import React, { useMemo } from "react";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useRestoreScroll } from "../shared/useRestoreScroll";
import { useGetMovieItemsQuery } from "./movie.api";
import { BrowseEntry, PosterBrowser } from "./PosterBrowser";
import { isRecentlyAdded } from "./recentlyAdded";
import { groupSeries } from "./series";
import { seriesPath } from "./movieSections";
import { TmdbAttribution } from "./TmdbAttribution";

/** The series as a grid of posters, by name. */
export const SeriesListPage: React.FC = () => {
    const { data: items, isError } = useGetMovieItemsQuery("tv");
    const series = useMemo(() => groupSeries(items ?? []), [items]);
    const entries = useMemo<BrowseEntry[]>(
        () =>
            series.map(({ name, episodes }) => ({
                key: name,
                name,
                item: episodes[0],
                addedAt: Math.max(...episodes.map((e) => e.addedAt)),
                to: seriesPath(name),
                caption: `${episodes.length} ${episodes.length === 1 ? "episode" : "episodes"}`,
                isNew: episodes.some((e) => isRecentlyAdded(e)),
            })),
        [series],
    );
    useRestoreScroll(items !== undefined);

    if (isError) return <Alert severity="error">The series could not be read.</Alert>;
    if (!items) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <PosterBrowser entries={entries} noun={{ one: "series", many: "series" }} storageKey="vid.browse.tv" />
            <TmdbAttribution />
        </Box>
    );
};
