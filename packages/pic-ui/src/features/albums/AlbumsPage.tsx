import { Alert, Box, Button, Card, CardActionArea, CardContent, CardMedia, CircularProgress, TextField, Typography } from "@mui/material";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { ItemMenuButton } from "../../common/ItemMenu";
import { useCreateAlbumMutation, useGetAlbumsQuery } from "../timeline/timeline.api";
import { useAlbumActions } from "./useAlbumActions";

/** Every album as a tile with its cover, and a field to make a new one. */
export const AlbumsPage = () => {
    const { data, isLoading, isError } = useGetAlbumsQuery();
    const [createAlbum] = useCreateAlbumMutation();
    const { entries, dialogs } = useAlbumActions();
    const [name, setName] = useState("");
    const create = () => {
        const text = name.trim();
        if (!text) return;
        setName("");
        void createAlbum({ name: text });
    };
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", my: 1 }}>
                <TextField
                    size="small"
                    label="New album"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && create()}
                />
                <Button variant="contained" disabled={!name.trim()} onClick={create}>
                    Create
                </Button>
            </Box>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The albums could not be loaded</Alert>}
            {data && !data.length && (
                <Alert severity="info">No albums yet. Make one here, or from the album button when you view a photo.</Alert>
            )}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(auto-fill, 160px)" }, gap: 1 }}>
                {data?.map((a) => (
                    <Card key={a.id} sx={{ position: "relative" }}>
                        <CardActionArea component={Link} to={`/albums/${a.id}`}>
                            {a.cover ? (
                                <CardMedia
                                    component="img"
                                    sx={{ aspectRatio: "1 / 1", height: "auto" }}
                                    image={apiUrl(`photos/${a.cover.id}/image/thumb?v=${a.cover.sha256}`)}
                                    alt=""
                                />
                            ) : (
                                <Box sx={{ aspectRatio: "1 / 1", bgcolor: "action.hover" }} />
                            )}
                            <CardContent sx={{ p: 1 }}>
                                <Typography noWrap>{a.name}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {a.count} photos
                                </Typography>
                            </CardContent>
                        </CardActionArea>
                        <Box sx={{ position: "absolute", top: 4, right: 4 }}>
                            <ItemMenuButton
                                items={entries(a)}
                                label={`Menu for ${a.name}`}
                                size="small"
                                sx={{ color: "common.white", bgcolor: "rgba(0,0,0,0.5)", "&:hover": { bgcolor: "rgba(0,0,0,0.7)" } }}
                            />
                        </Box>
                    </Card>
                ))}
            </Box>
            {dialogs}
        </Box>
    );
};
