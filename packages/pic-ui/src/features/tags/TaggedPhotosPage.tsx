import { Alert, Box, Button, CircularProgress, Dialog } from "@mui/material";
import { TimelinePhoto } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { useGetTaggedPhotosQuery } from "../timeline/timeline.api";

const TILE = 140;

/** The photos with one tag. A tile opens a larger view. */
export const TaggedPhotosPage = () => {
    const id = Number(useParams().id);
    const { data, isLoading, isError } = useGetTaggedPhotosQuery(id);
    const [enlarged, setEnlarged] = useState<TimelinePhoto | null>(null);
    const portalContainer = usePortalContainerRef();
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Button component={Link} to="/tags">
                All tags
            </Button>
            {data && <b>{data.tag.name}</b>}
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The tag has no photos any more, or could not be loaded</Alert>}
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: "2px" }}>
                {data?.photos.map((p) => (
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
