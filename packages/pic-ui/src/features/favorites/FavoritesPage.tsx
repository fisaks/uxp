import { Alert, Box, CircularProgress } from "@mui/material";
import React from "react";
import { PhotoGrid } from "../selection/PhotoGrid";
import { useGetFavoritesQuery } from "../timeline/timeline.api";

/** The photos the current user has hearted. */
export const FavoritesPage = () => {
    const { data, isLoading, isError } = useGetFavoritesQuery();
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The favorites could not be loaded</Alert>}
            {data && !data.length && <Alert severity="info">No favorites yet. Press the heart when you view a photo.</Alert>}
            {data && <PhotoGrid photos={data} header={{ title: "Favorites", subtitle: `${data.length} photos` }} extraActions={() => ({ trashInMore: true })} />}
        </Box>
    );
};
