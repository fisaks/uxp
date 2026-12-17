import { Alert, Box, CircularProgress, TextField } from "@mui/material";
import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { PhotoGrid } from "../selection/PhotoGrid";
import { useSearchPhotosQuery } from "../timeline/timeline.api";

/** The photos that match the words in the `q` query, best match first. */
export const SearchPage = () => {
    const [params, setParams] = useSearchParams();
    const q = params.get("q")?.trim() ?? "";
    const [text, setText] = useState(q);
    const { data, isFetching, isError } = useSearchPhotosQuery(q, { skip: !q });
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <TextField
                size="small"
                fullWidth
                autoFocus={!q}
                placeholder="Search photos"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && text.trim() && setParams({ q: text.trim() })}
                sx={{ my: 1 }}
            />
            {isFetching && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The search is not available</Alert>}
            {data && !data.length && <Alert severity="info">No photo matches all the words.</Alert>}
            {data && <PhotoGrid photos={data} />}
        </Box>
    );
};
