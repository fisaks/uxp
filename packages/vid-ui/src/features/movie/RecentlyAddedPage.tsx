import { Box, CircularProgress, Typography } from "@mui/material";
import React from "react";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { MovieTile } from "./MovieTile";
import { RECENT_DAYS, useRecentlyAdded } from "./recentlyAdded";

/** The films and the new episodes of the recent days, the newest first. */
export const RecentlyAddedPage: React.FC = () => {
    const entries = useRecentlyAdded();
    if (!entries) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;
    if (entries.length === 0) return <Typography sx={{ p: 2 }}>{`Nothing was added in the last ${RECENT_DAYS} days.`}</Typography>;

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
                {entries.map((e) => (
                    <MovieTile key={e.key} item={e.item} to={e.to} title={e.name} caption={e.caption} />
                ))}
            </Box>
        </Box>
    );
};
