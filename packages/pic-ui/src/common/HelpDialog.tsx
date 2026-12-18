import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React from "react";

export type HelpSections = { touch: string[]; desktop: string[] };

/** A "How to use" dialog; the list for the kind of device in use comes first (touch screens usually have no keyboard). */
export const HelpDialog = ({ title, sections, onClose }: { title: string; sections: HelpSections; onClose: () => void }) => {
    const portalContainer = usePortalContainerRef();
    const touchFirst = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    const lists: [string, string[]][] = [
        ["Touch screen", sections.touch],
        ["Mouse and keyboard", sections.desktop],
    ];
    if (!touchFirst) lists.reverse();
    return (
        <Dialog open onClose={onClose} container={portalContainer.current} disableEnforceFocus>
            <DialogTitle>{title}</DialogTitle>
            <DialogContent>
                {lists.map(([heading, lines]) => (
                    <Box key={heading} sx={{ mb: 1.5 }}>
                        <Typography variant="subtitle2">{heading}</Typography>
                        {lines.map((l) => (
                            <Typography key={l} variant="body2">
                                {l}
                            </Typography>
                        ))}
                    </Box>
                ))}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
};
