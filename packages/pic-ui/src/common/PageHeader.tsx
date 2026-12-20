import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ChecklistIcon from "@mui/icons-material/Checklist";
import { Box, IconButton, Typography } from "@mui/material";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import { HelpDialog, HelpSections } from "./HelpDialog";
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
    /** Extra control between the title and the buttons (the timeline's month picker). */
    extra?: ReactNode;
    /** Control right after the title (the Flashback page's project switch). */
    titleExtra?: ReactNode;
    /** The "How to use" dialog of pages that are not a photo grid. */
    help?: { title: string; sections: HelpSections };
};

// The UXP app bar is fixed at the top of the screen (Toolbar height: 56 px, 64 px from `sm`), so the header sticks right under it.
export const APP_BAR = { xs: 56, sm: 64 };

const GRID_HELP = {
    touch: [
        "Tap a photo: open it",
        "Long-press a photo: start selecting (while selecting: select everything from the last photo you picked up to this one)",
        "While selecting, tap photos to add or remove them",
        "The tick button at the top also starts selecting",
        "The number at the left of the bar cancels the selection",
        "Photos page, ⋯ menu: Highlight… marks albums and tags with colored borders",
    ],
    desktop: [
        "Click a photo: open it",
        "Click the circle in the corner of a photo, or Ctrl-click: select it (while selecting, a plain click does too)",
        "Shift-click: select everything between the last photo you picked and this one",
        "The tick button at the top also starts selecting",
        "Esc: cancel the selection",
        "Photos page, ⋯ menu: Highlight… marks albums and tags with colored borders",
    ],
};

/** One slim row, kept in view while scrolling: back arrow, title with a small subtitle, select, ⋯ menu. */
export const PageHeader = ({ title, subtitle, backTo, menu, selection, extra, titleExtra, help }: PageHeaderProps) => {
    const portalContainer = usePortalContainerRef();
    const [showHelp, setShowHelp] = useState(false);
    // "How to use" is the last entry of every page with a grid.
    const entries: MenuEntry[] = [...(menu ?? []), { label: "How to use", onClick: () => setShowHelp(true) }];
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
                <Box sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center" }}>
                    <Box sx={{ minWidth: 0 }}>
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
                    {titleExtra}
                </Box>
                {extra}
                {selection && !selection.active && (
                    <TooltipIconButton tooltip="Select photos" tooltipPortal={portalContainer} onClick={selection.onStart}>
                        <ChecklistIcon />
                    </TooltipIconButton>
                )}
                <ItemMenuButton items={entries} label="More" edge="end" />
            </Box>
            {showHelp && (
                <HelpDialog
                    title={help?.title ?? "Selecting photos"}
                    sections={help?.sections ?? GRID_HELP}
                    onClose={() => setShowHelp(false)}
                />
            )}
        </Box>
    );
};
