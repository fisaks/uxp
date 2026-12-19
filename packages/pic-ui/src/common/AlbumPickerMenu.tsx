import AddIcon from "@mui/icons-material/Add";
import { Box, Dialog, Divider, ListItemIcon, Menu, MenuItem, MenuList, TextField, useMediaQuery, useTheme } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useRef, useState } from "react";

type Album = { id: number; name: string };

/** From this many albums the menu gets a filter field. */
const FILTER_FROM = 12;

/** Menu to pick an album (or a tag, see `noun`) (a panel at the top of the screen on a phone). The filter field (from FILTER_FROM albums) and "New album…" stay on top, so neither scrolls away in a long list. `checked` ticks the albums that already hold the photo. */
export const AlbumPickerMenu = ({
    anchor,
    albums,
    checked,
    onPick,
    onNew,
    onClose,
    noun = "album",
}: {
    anchor: HTMLElement | null;
    albums: Album[] | undefined;
    checked?: (id: number) => boolean;
    onPick: (album: Album) => void;
    onNew: () => void;
    onClose: () => void;
    /** What the list holds, for the labels; tags use the same menu. */
    noun?: string;
}) => {
    const portalContainer = usePortalContainerRef();
    const phone = useMediaQuery(useTheme().breakpoints.down("sm"));
    const [filter, setFilter] = useState("");
    const input = useRef<HTMLInputElement>(null);
    const filterable = (albums?.length ?? 0) >= FILTER_FROM;
    const shown = filterable ? albums?.filter((a) => a.name.toLowerCase().includes(filter.trim().toLowerCase())) : albums;
    const content = (
        <>
            <Box sx={{ position: "sticky", top: 0, bgcolor: "background.paper", zIndex: 1, pt: 1 }}>
                {filterable && (
                    <Box sx={{ px: 2, pb: 1 }}>
                        <TextField
                            inputRef={input}
                            size="small"
                            fullWidth
                            placeholder={`Filter ${noun}s`}
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                            onKeyDown={(e) => e.stopPropagation()} // the menu would otherwise take typed letters as jump-to-item
                        />
                    </Box>
                )}
                <MenuItem onClick={onNew} sx={{ color: "primary.main" }}>
                    <ListItemIcon sx={{ color: "inherit", minWidth: 32 }}>
                        <AddIcon fontSize="small" />
                    </ListItemIcon>
                    New {noun}…
                </MenuItem>
                <Divider />
            </Box>
            {shown?.map((a) => (
                <MenuItem key={a.id} selected={checked?.(a.id)} onClick={() => onPick(a)}>
                    {checked?.(a.id) ? "✓ " : ""}
                    {a.name}
                </MenuItem>
            ))}
        </>
    );
    const onEntered = () => input.current?.focus();
    const onExited = () => setFilter("");

    // On a phone the on-screen keyboard would cover the lower part of a menu under its button, and the filter result with it:
    // the list is a panel at the top of the screen instead, short enough to stay above the keyboard.
    if (phone) {
        return (
            <Dialog
                open={!!anchor}
                onClose={onClose}
                container={portalContainer.current}
                fullWidth
                maxWidth="xs"
                slotProps={{ transition: { onEntered, onExited } }}
                sx={{ "& .MuiDialog-container": { alignItems: "flex-start" } }}
                PaperProps={{ sx: { m: 1, mt: 2, width: "calc(100% - 16px)", maxHeight: "40vh", "@supports (height: 1dvh)": { maxHeight: "40dvh" }, backgroundImage: "none" } }}
            >
                <MenuList sx={{ pt: 0 }}>{content}</MenuList>
            </Dialog>
        );
    }
    return (
        <Menu
            anchorEl={anchor}
            open={!!anchor}
            onClose={onClose}
            container={portalContainer.current}
            // No dark-mode elevation tint: the sticky top part has the plain paper colour, so the tint would make it a different shade than the list.
            slotProps={{ paper: { sx: { backgroundImage: "none" } }, list: { sx: { pt: 0 } }, transition: { onEntered, onExited } }}
        >
            {content}
        </Menu>
    );
};
