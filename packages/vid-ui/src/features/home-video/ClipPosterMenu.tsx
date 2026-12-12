import ImageIcon from "@mui/icons-material/Image";
import { Box, Button, CircularProgress, IconButton, ListItemText, Menu, MenuItem } from "@mui/material";
import { HomeVideoClip } from "@vid/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useSetPosterMutation } from "./home-video.api";

/** Changes the poster of a clip: a random frame, or the frame the player is on now. On a desktop it is a "Poster" button; on a phone, where the row has no room, an icon button. */
export const ClipPosterMenu: React.FC<{ clip: HomeVideoClip; getPosition: () => number }> = ({ clip, getPosition }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const [setPoster, { isLoading }] = useSetPosterMutation();
    const choose = (sec?: number) => () => {
        setAnchor(null);
        void setPoster({ id: clip.id, request: { sec } });
    };

    return (
        <>
            <Button
                size="small"
                disabled={isLoading}
                startIcon={isLoading ? <CircularProgress size={16} /> : <ImageIcon />}
                onClick={(e) => setAnchor(e.currentTarget)}
                sx={{ display: { xs: "none", sm: "inline-flex" } }}
            >
                Poster
            </Button>
            <Box sx={{ display: { xs: "inline-flex", sm: "none" } }}>
                <IconButton aria-label="Poster" size="small" disabled={isLoading} onClick={(e) => setAnchor(e.currentTarget)}>
                    {isLoading ? <CircularProgress size={20} /> : <ImageIcon />}
                </IconButton>
            </Box>
            <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)} container={() => portalContainer.current}>
                <MenuItem onClick={choose()}>
                    <ListItemText>New poster: random frame</ListItemText>
                </MenuItem>
                {/* The position is read when the menu item is chosen, so it is where the player is paused. */}
                <MenuItem onClick={() => choose(Math.round(getPosition() * 100) / 100)()}>
                    <ListItemText>New poster: current frame</ListItemText>
                </MenuItem>
            </Menu>
        </>
    );
};
