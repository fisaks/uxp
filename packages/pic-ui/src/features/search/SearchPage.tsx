import { Alert, Box, CircularProgress, Dialog, TextField } from "@mui/material";
import { TimelinePhoto } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { useSearchPhotosQuery } from "../timeline/timeline.api";

const TILE = 140;

/** The photos that match the words in the `q` query, best match first. A tile opens a larger view. */
export const SearchPage = () => {
    const [params, setParams] = useSearchParams();
    const q = params.get("q")?.trim() ?? "";
    const [text, setText] = useState(q);
    const { data, isFetching, isError } = useSearchPhotosQuery(q, { skip: !q });
    const [enlarged, setEnlarged] = useState<TimelinePhoto | null>(null);
    const portalContainer = usePortalContainerRef();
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
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: "2px" }}>
                {data?.map((p) => (
                    <img
                        key={p.id}
                        src={apiUrl(`photos/${p.id}/image/thumb?v=${p.sha256}`)}
                        alt=""
                        loading="lazy"
                        onClick={() => setEnlarged(p)}
                        style={{ width: TILE, height: TILE, objectFit: "cover", cursor: "pointer" }}
                    />
                ))}
            </Box>
            <Dialog
                open={!!enlarged}
                onClose={() => setEnlarged(null)}
                maxWidth={false}
                PaperProps={{ sx: { bgcolor: "black", m: 1 } }}
                container={portalContainer.current}
            >
                {enlarged && (
                    <img
                        src={apiUrl(`photos/${enlarged.id}/image/preview?v=${enlarged.sha256}`)}
                        alt=""
                        onClick={() => setEnlarged(null)}
                        style={{ width: "96vw", height: "94vh", objectFit: "contain", display: "block", cursor: "pointer" }}
                    />
                )}
            </Dialog>
        </Box>
    );
};
