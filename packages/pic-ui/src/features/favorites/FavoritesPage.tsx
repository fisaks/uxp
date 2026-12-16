import { Alert, Box, Button, CircularProgress, Dialog } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { TimelinePhoto } from "@pic/common";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { useGetFavoritesQuery } from "../timeline/timeline.api";

const TILE = 140;

/** The photos the current user has hearted. A tile opens a larger view. */
export const FavoritesPage = () => {
    const { data, isLoading, isError } = useGetFavoritesQuery();
    const [enlarged, setEnlarged] = useState<TimelinePhoto | null>(null);
    const portalContainer = usePortalContainerRef();
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Button component={Link} to="/">
                Back to the photos
            </Button>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The favorites could not be loaded</Alert>}
            {data && !data.length && <Alert severity="info">No favorites yet. Press the heart when you view a photo.</Alert>}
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
            <Dialog open={!!enlarged} onClose={() => setEnlarged(null)} maxWidth={false} PaperProps={{ sx: { bgcolor: "black", m: 1 } }} container={portalContainer.current}>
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
