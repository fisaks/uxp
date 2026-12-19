import AddIcon from "@mui/icons-material/Add";
import { Alert, Box, Button, Card, CardActionArea, CardContent, CardMedia, CircularProgress, IconButton, TextField, Typography } from "@mui/material";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { ItemMenuButton } from "../../common/ItemMenu";
import { useListSlideshow } from "../slideshow/useListSlideshow";
import { useCreateAlbumMutation, useGetAlbumsQuery, useLazyGetAlbumQuery } from "../timeline/timeline.api";
import { useAlbumActions } from "./useAlbumActions";

/** Every album as a tile with its cover. The field filters them by name; a name that no album has can be made into a new one. */
export const AlbumsPage = () => {
    const { data, isLoading, isError } = useGetAlbumsQuery();
    const [createAlbum] = useCreateAlbumMutation();
    const { entries, dialogs } = useAlbumActions();
    const [loadAlbum] = useLazyGetAlbumQuery();
    const slideshow = useListSlideshow(async (id) => (await loadAlbum(id, true).unwrap()).photos);
    const [text, setText] = useState("");
    const name = text.trim();
    const needle = name.toLowerCase();
    const shown = data?.filter((a) => a.name.toLowerCase().includes(needle));
    // Offered while the name is new, so a duplicate is not made by mistake.
    const canCreate = !!data && !!name && !data.some((a) => a.name.toLowerCase() === needle);
    const create = () => {
        if (!canCreate) return;
        setText("");
        void createAlbum({ name });
    };
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", my: 1 }}>
                <TextField
                    size="small"
                    placeholder="Filter or create album"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && create()}
                    sx={{ flex: { xs: 1, sm: "0 1 320px" } }}
                />
                {canCreate && (
                    <>
                        <Button variant="contained" onClick={create} sx={{ display: { xs: "none", sm: "inline-flex" } }}>
                            Create
                        </Button>
                        <IconButton
                            color="primary"
                            aria-label={`Create the album "${name}"`}
                            onClick={create}
                            sx={{ display: { xs: "inline-flex", sm: "none" } }}
                        >
                            <AddIcon />
                        </IconButton>
                    </>
                )}
            </Box>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The albums could not be loaded</Alert>}
            {data && !data.length && (
                <Alert severity="info">No albums yet. Type a name above and press +, or use the album button when you view a photo.</Alert>
            )}
            {data && !!data.length && !shown?.length && <Alert severity="info">No album has that name. Press + to make it.</Alert>}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(auto-fill, 160px)" }, gap: 1 }}>
                {shown?.map((a) => (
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
                                items={[slideshow.entry(a.id), ...entries(a)]}
                                label={`Menu for ${a.name}`}
                                size="small"
                                sx={{ color: "common.white", bgcolor: "rgba(0,0,0,0.5)", "&:hover": { bgcolor: "rgba(0,0,0,0.7)" } }}
                            />
                        </Box>
                    </Card>
                ))}
            </Box>
            {dialogs}
            {slideshow.element}
        </Box>
    );
};
