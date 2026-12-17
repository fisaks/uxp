import { Alert, Box, Button, CircularProgress } from "@mui/material";
import React from "react";
import { Link, useParams } from "react-router-dom";
import { PhotoGrid } from "../selection/PhotoGrid";
import { useGetTaggedPhotosQuery } from "../timeline/timeline.api";

/** The photos with one tag. */
export const TaggedPhotosPage = () => {
    const id = Number(useParams().id);
    const { data, isLoading, isError } = useGetTaggedPhotosQuery(id);
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Button component={Link} to="/tags">
                All tags
            </Button>
            {data && <b>{data.tag.name}</b>}
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The tag has no photos any more, or could not be loaded</Alert>}
            {data && <PhotoGrid photos={data.photos} />}
        </Box>
    );
};
