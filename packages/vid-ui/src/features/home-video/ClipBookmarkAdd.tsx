import BookmarkAddIcon from "@mui/icons-material/BookmarkAdd";
import { Box, Button, CircularProgress, IconButton } from "@mui/material";
import { HomeVideoClip } from "@vid/common";
import React from "react";
import { useAddBookmarkMutation } from "./home-video.api";

/** Bookmarks the place the player is at. On a desktop it is an "Add bookmark" button; on a phone, where the row has no room, an icon button. */
export const ClipBookmarkAdd: React.FC<{ clip: HomeVideoClip; getPosition: () => number }> = ({ clip, getPosition }) => {
    const [addBookmark, { isLoading }] = useAddBookmarkMutation();
    const add = () => void addBookmark({ id: clip.id, bookmark: { sec: Math.round(getPosition() * 10) / 10 } });

    return (
        <>
            <Button
                size="small"
                disabled={isLoading}
                startIcon={isLoading ? <CircularProgress size={16} /> : <BookmarkAddIcon />}
                onClick={add}
                sx={{ display: { xs: "none", sm: "inline-flex" } }}
            >
                Bookmark
            </Button>
            <Box sx={{ display: { xs: "inline-flex", sm: "none" } }}>
                <IconButton aria-label="Add bookmark" size="small" disabled={isLoading} onClick={add}>
                    {isLoading ? <CircularProgress size={20} /> : <BookmarkAddIcon />}
                </IconButton>
            </Box>
        </>
    );
};
