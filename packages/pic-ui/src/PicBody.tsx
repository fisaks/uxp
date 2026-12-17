import { Alert, Box, Button, TextField } from "@mui/material";
import { AppBodyContent } from "@uxp/ui-lib";
import React, { useState } from "react";
import { WebSocketConfig } from "./WebSocketConfig";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { AlbumPage } from "./features/albums/AlbumPage";
import { AlbumsPage } from "./features/albums/AlbumsPage";
import { FavoritesPage } from "./features/favorites/FavoritesPage";
import { GuessedDates } from "./features/guessed/GuessedDates";
import { ScanLibrary } from "./features/library/ScanLibrary";
import { useGetStatusQuery } from "./features/status/status.api";
import { SearchPage } from "./features/search/SearchPage";
import { TagsPage } from "./features/tags/TagsPage";
import { TaggedPhotosPage } from "./features/tags/TaggedPhotosPage";
import { TimelineGrid } from "./features/timeline/TimelineGrid";

/** Enter goes to the search page with the words. */
const SearchBox = () => {
    const [text, setText] = useState("");
    const navigate = useNavigate();
    return (
        <TextField
            size="small"
            placeholder="Search photos"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
                if (e.key === "Enter" && text.trim()) navigate(`/search?q=${encodeURIComponent(text.trim())}`);
            }}
            sx={{ ml: "auto" }}
        />
    );
};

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
                <SearchBox />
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
                <Route path="/search" element={<SearchPage />} />
                <Route path="/tags" element={<TagsPage />} />
                <Route path="/tags/:id" element={<TaggedPhotosPage />} />
                <Route path="*" element={<Navigate to="/" replace={true} />} />
            </Routes>
        </AppBodyContent>
    </WebSocketConfig>
);
