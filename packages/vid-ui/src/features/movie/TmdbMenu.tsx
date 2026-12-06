import MoreVertIcon from "@mui/icons-material/MoreVert";
import { CircularProgress, IconButton, ListItemText, Menu, MenuItem } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";

type TmdbMenuProps = {
    refreshing: boolean;
    onRefresh: () => void;
    onChange: () => void;
};

/** The rarely needed ways to fix the TMDB entry of a film or series, behind a three-dot button. */
export const TmdbMenu: React.FC<TmdbMenuProps> = ({ refreshing, onRefresh, onChange }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const choose = (action: () => void) => () => {
        setAnchor(null);
        action();
    };

    return (
        <>
            <IconButton aria-label="TMDB" disabled={refreshing} onClick={(e) => setAnchor(e.currentTarget)}>
                {refreshing ? <CircularProgress size={24} /> : <MoreVertIcon />}
            </IconButton>
            <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)} container={() => portalContainer.current}>
                <MenuItem onClick={choose(onRefresh)}>
                    <ListItemText>Refresh from TMDB</ListItemText>
                </MenuItem>
                <MenuItem onClick={choose(onChange)}>
                    <ListItemText>Change TMDB entry</ListItemText>
                </MenuItem>
            </Menu>
        </>
    );
};
