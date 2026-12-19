import { Alert, Box, Card, CardActionArea, CardContent, CardMedia, CircularProgress, TextField, Typography } from "@mui/material";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { ItemMenuButton } from "../../common/ItemMenu";
import { useListSlideshow } from "../slideshow/useListSlideshow";
import { useGetTagsQuery, useLazyGetTaggedPhotosQuery } from "../timeline/timeline.api";
import { useTagActions } from "./useTagActions";

/** Every tag in use as a tile (the field filters them by name) with a cover photo and the photo count; a tile opens the photos that carry the tag, its ⋯ menu renames, merges or deletes it. */
export const TagsPage = () => {
    const { data, isLoading, isError } = useGetTagsQuery();
    const { entries, dialogs } = useTagActions();
    const [loadTagged] = useLazyGetTaggedPhotosQuery();
    const slideshow = useListSlideshow(async (id) => (await loadTagged(id, true).unwrap()).photos);
    const [text, setText] = useState("");
    const needle = text.trim().toLowerCase();
    const shown = data?.filter((t) => t.name.toLowerCase().includes(needle));

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            {!!data?.length && (
                <TextField
                    size="small"
                    placeholder="Filter tags"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    sx={{ my: 1, width: { xs: "100%", sm: 320 } }}
                />
            )}
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The tags could not be loaded</Alert>}
            {data && !data.length && <Alert severity="info">No tags yet. Add one when you view a photo.</Alert>}
            {!!data?.length && !shown?.length && <Alert severity="info">No tag has that name.</Alert>}
            <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 1, mt: 1 }}>
                {shown?.map((t) => (
                    <Card key={t.id} sx={{ position: "relative" }}>
                        <CardActionArea component={Link} to={`/tags/${t.id}`}>
                            <CardMedia
                                component="img"
                                sx={{ aspectRatio: "1 / 1", height: "auto" }}
                                image={apiUrl(`photos/${t.cover.id}/image/thumb?v=${t.cover.sha256}`)}
                                alt=""
                            />
                            <CardContent sx={{ p: 1 }}>
                                <Typography noWrap>{t.name}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {t.count} photos
                                </Typography>
                            </CardContent>
                        </CardActionArea>
                        <Box sx={{ position: "absolute", top: 4, right: 4 }}>
                            <ItemMenuButton
                                items={[slideshow.entry(t.id), ...entries(t)]}
                                label={`Menu for ${t.name}`}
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
