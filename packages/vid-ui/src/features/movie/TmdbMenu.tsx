import MoreVertIcon from "@mui/icons-material/MoreVert";
import { CircularProgress, IconButton, ListItemText, Menu, MenuItem } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";

type TmdbMenuProps = {
    refreshing: boolean;
    onRefresh?: () => void;
    onChange?: () => void;
    /** Films with editions: the way to delete the edition that is shown. */
    onDeleteEdition?: () => void;
};

/** The rarely needed ways to fix the TMDB entry of a film or series, or to delete an edition, behind a three-dot button. */
export const TmdbMenu: React.FC<TmdbMenuProps> = ({ refreshing, onRefresh, onChange, onDeleteEdition }) => {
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
                {onDeleteEdition && (
                    <MenuItem onClick={choose(onDeleteEdition)}>
                        <ListItemText sx={{ color: "error.main" }}>Delete edition</ListItemText>
                    </MenuItem>
                )}
            </Menu>
        </>
    );
};
