import { Alert, Box } from "@mui/material";
import { AppBodyContent } from "@uxp/ui-lib";
import React from "react";
import { WebSocketConfig } from "./WebSocketConfig";
import { Navigate, Route, Routes } from "react-router-dom";
import { AlbumPage } from "./features/albums/AlbumPage";
import { AlbumsPage } from "./features/albums/AlbumsPage";
import { CastBar } from "./features/cast/CastBar";
import { FavoritesPage } from "./features/favorites/FavoritesPage";
import { FlashbackPage } from "./features/flashback/FlashbackPage";
import { FlashbacksPage } from "./features/flashback/FlashbacksPage";
import { GuessedDates } from "./features/guessed/GuessedDates";
import { LibraryPage } from "./features/library/LibraryPage";
import { UndoProvider } from "./common/UndoProvider";
import { AddTargetProvider } from "./features/flashback/AddTargetProvider";
import { PicShell } from "./features/nav/PicShell";
import { useGetStatusQuery } from "./features/status/status.api";
import { SearchPage } from "./features/search/SearchPage";
import { TrashPage } from "./features/trash/TrashPage";
import { TagsPage } from "./features/tags/TagsPage";
import { TaggedPhotosPage } from "./features/tags/TaggedPhotosPage";
import { TimelineGrid } from "./features/timeline/TimelineGrid";

const HomePage = () => {
    const { data, isError } = useGetStatusQuery();
    return (
        <Box sx={{ p: { xs: 0, sm: 2 } }}>
            {isError && <Alert severity="error">The photo server cannot be reached</Alert>}
            {data && !data.mediaRootAvailable && <Alert severity="warning">The folder with the photos is not set or cannot be read</Alert>}
            <TimelineGrid />
        </Box>
    );
};

export const PicBody = () => (
    <WebSocketConfig>
        <AppBodyContent appHaveOwnLeftSideBar={false}>
            <UndoProvider>
                <AddTargetProvider>
                    <PicShell>
                        <Routes>
                            <Route path="/" element={<HomePage />} />
                            <Route path="/library" element={<LibraryPage />} />
                            <Route path="/trash" element={<TrashPage />} />
                            <Route path="/guessed" element={<GuessedDates />} />
                            <Route path="/favorites" element={<FavoritesPage />} />
                            <Route path="/albums" element={<AlbumsPage />} />
                            <Route path="/albums/:id" element={<AlbumPage />} />
                            <Route path="/search" element={<SearchPage />} />
                            <Route path="/tags" element={<TagsPage />} />
                            <Route path="/tags/:id" element={<TaggedPhotosPage />} />
                            <Route path="/flashback" element={<FlashbackPage />} />
                            <Route path="/flashbacks" element={<FlashbacksPage />} />
                            <Route path="*" element={<Navigate to="/" replace={true} />} />
                        </Routes>
                    </PicShell>
                    <CastBar />
                </AddTargetProvider>
            </UndoProvider>
        </AppBodyContent>
    </WebSocketConfig>
);
