import MoreVertIcon from "@mui/icons-material/MoreVert";
import { CircularProgress, Divider, IconButton, ListItemText, Menu, MenuItem, Switch } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";

type MovieMenuProps = {
    refreshing: boolean;
    onRefresh?: () => void;
    onChange?: () => void;
    /** Films with editions: the way to delete the edition that is shown. */
    onDeleteEdition?: () => void;
    /** Series: whether an episode goes on with the next one. */
    autoplay?: { value: boolean; onChange: (value: boolean) => void };
    /** Takes the film or series off Continue watching; only given when it is on the list. */
    onRemoveContinue?: () => void;
    /** Opens the dialog that makes the copies of the tracks ahead. */
    onPrepareAudio?: () => void;
};

/** The rarely needed ways to fix the TMDB entry of a film or series, to delete an edition, or to set the autoplay of a series, behind a three-dot button. */
export const MovieMenu: React.FC<MovieMenuProps> = ({ refreshing, onRefresh, onChange, onDeleteEdition, autoplay, onRemoveContinue, onPrepareAudio }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const choose = (action: () => void) => () => {
        setAnchor(null);
        action();
    };

    return (
        <>
            <IconButton aria-label="More" disabled={refreshing} onClick={(e) => setAnchor(e.currentTarget)}>
                {refreshing ? <CircularProgress size={24} /> : <MoreVertIcon />}
            </IconButton>
            <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)} container={() => portalContainer.current}>
                {autoplay && (
                    <MenuItem onClick={() => autoplay.onChange(!autoplay.value)}>
                        <ListItemText>Autoplay next episode</ListItemText>
                        <Switch edge="end" checked={autoplay.value} disableRipple tabIndex={-1} />
                    </MenuItem>
                )}
                {autoplay && (onRefresh || onChange || onRemoveContinue || onPrepareAudio) && <Divider />}
                {onRefresh && (
                    <MenuItem onClick={choose(onRefresh)}>
                        <ListItemText>Refresh from TMDB</ListItemText>
                    </MenuItem>
                )}
                {onChange && (
                    <MenuItem onClick={choose(onChange)}>
                        <ListItemText>Change TMDB entry</ListItemText>
                    </MenuItem>
                )}
                {onPrepareAudio && (
                    <MenuItem onClick={choose(onPrepareAudio)}>
                        <ListItemText>Prepare audio</ListItemText>
                    </MenuItem>
                )}
                {onRemoveContinue && (
                    <MenuItem onClick={choose(onRemoveContinue)}>
                        <ListItemText>Remove from Continue watching</ListItemText>
                    </MenuItem>
                )}
                {onDeleteEdition && (
                    <MenuItem onClick={choose(onDeleteEdition)}>
                        <ListItemText sx={{ color: "error.main" }}>Delete edition</ListItemText>
                    </MenuItem>
                )}
            </Menu>
        </>
    );
};
