import { Alert, Box, Button } from "@mui/material";
import { AppBodyContent } from "@uxp/ui-lib";
import React from "react";
import { WebSocketConfig } from "./WebSocketConfig";
import { Link, Navigate, Route, Routes } from "react-router-dom";
import { AlbumPage } from "./features/albums/AlbumPage";
import { AlbumsPage } from "./features/albums/AlbumsPage";
import { FavoritesPage } from "./features/favorites/FavoritesPage";
import { GuessedDates } from "./features/guessed/GuessedDates";
import { ScanLibrary } from "./features/library/ScanLibrary";
import { useGetStatusQuery } from "./features/status/status.api";
import { TagsPage } from "./features/tags/TagsPage";
import { TaggedPhotosPage } from "./features/tags/TaggedPhotosPage";
import { TimelineGrid } from "./features/timeline/TimelineGrid";

const HomePage = () => {
    const { data, isError } = useGetStatusQuery();
    return (
        <Box sx={{ p: { xs: 0, sm: 2 } }}>
            {isError && <Alert severity="error">The photo server cannot be reached</Alert>}
            {data && !data.mediaRootAvailable && <Alert severity="warning">The folder with the photos is not set or cannot be read</Alert>}
            <Box sx={{ display: "flex", alignItems: "center" }}>
                <ScanLibrary />
                <Button component={Link} to="/guessed">
                    Guessed dates
                </Button>
                <Button component={Link} to="/favorites">
                    Favorites
                </Button>
                <Button component={Link} to="/albums">
                    Albums
                </Button>
                <Button component={Link} to="/tags">
                    Tags
                </Button>
            </Box>
            <TimelineGrid />
        </Box>
    );
};

export const PicBody = () => (
    <WebSocketConfig>
        <AppBodyContent appHaveOwnLeftSideBar={false}>
            <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/guessed" element={<GuessedDates />} />
                <Route path="/favorites" element={<FavoritesPage />} />
                <Route path="/albums" element={<AlbumsPage />} />
                <Route path="/albums/:id" element={<AlbumPage />} />
                <Route path="/tags" element={<TagsPage />} />
                <Route path="/tags/:id" element={<TaggedPhotosPage />} />
                <Route path="*" element={<Navigate to="/" replace={true} />} />
            </Routes>
        </AppBodyContent>
    </WebSocketConfig>
);
