import { Alert, Box, Button, Chip, CircularProgress } from "@mui/material";
import React from "react";
import { Link } from "react-router-dom";
import { useGetTagsQuery } from "../timeline/timeline.api";

/** Every tag in use with its photo count; a tag opens the photos that carry it. */
export const TagsPage = () => {
    const { data, isLoading, isError } = useGetTagsQuery();
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Button component={Link} to="/">
                Back to the photos
            </Button>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The tags could not be loaded</Alert>}
            {data && !data.length && <Alert severity="info">No tags yet. Add one when you view a photo.</Alert>}
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mt: 1 }}>
                {data?.map((t) => (
                    <Chip key={t.id} component={Link} to={`/tags/${t.id}`} clickable label={`${t.name} (${t.count})`} />
                ))}
            </Box>
        </Box>
    );
};
