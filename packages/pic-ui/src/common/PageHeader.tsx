import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChecklistIcon from "@mui/icons-material/Checklist";
import { Box, IconButton, Typography } from "@mui/material";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ItemMenuButton, MenuEntry } from "./ItemMenu";

/** What a page with selectable photos hands to its header (the Select button). */
export type HeaderSelection = {
    active: boolean;
    onStart: () => void;
};

export type PageHeaderProps = {
    title?: string;
    subtitle?: string;
    /** Shows a back arrow that links here. */
    backTo?: string;
    /** Rare actions (rename, delete) under a ⋯ button. */
    menu?: MenuEntry[];
    /** Shows the Select button (hidden while selecting; the action bar has the count and cancel). */
    selection?: HeaderSelection;
    /** A second row kept under the first while scrolling (the timeline's year and month pickers). */
    below?: ReactNode;
};

// The UXP app bar is fixed at the top of the screen (Toolbar height: 56 px, 64 px from `sm`), so the header sticks right under it.
const APP_BAR = { xs: 56, sm: 64 };

/** One slim row, kept in view while scrolling: back arrow, title with a small subtitle, select, ⋯ menu. */
export const PageHeader = ({ title, subtitle, backTo, menu, selection, below }: PageHeaderProps) => {
    const portalContainer = usePortalContainerRef();
    return (
        <Box
            sx={{ position: "sticky", top: APP_BAR, zIndex: 2, bgcolor: "background.default", mx: { xs: -1, sm: 0 }, px: { xs: 1, sm: 0 } }}
        >
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, minHeight: 48, py: 0.5 }}>
                {backTo && (
                    <IconButton component={Link} to={backTo} aria-label="Back" edge="start">
                        <ArrowBackIcon />
                    </IconButton>
                )}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    {title && (
                        <Typography variant="h6" noWrap sx={{ lineHeight: 1.2 }}>
                            {title}
                        </Typography>
                    )}
                    {subtitle && (
                        <Typography variant="caption" color="text.secondary" noWrap component="div">
                            {subtitle}
                        </Typography>
                    )}
                </Box>
                {selection && !selection.active && (
                    <TooltipIconButton tooltip="Select photos" tooltipPortal={portalContainer} onClick={selection.onStart}>
                        <ChecklistIcon />
                    </TooltipIconButton>
                )}
                {!!menu?.length && <ItemMenuButton items={menu} label="More" edge="end" />}
            </Box>
            {below}
        </Box>
    );
};
