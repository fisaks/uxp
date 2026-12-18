import AddIcon from "@mui/icons-material/Add";
import { Box, Divider, ListItemIcon, Menu, MenuItem, TextField } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useRef, useState } from "react";

type Album = { id: number; name: string };

/** From this many albums the menu gets a filter field. */
const FILTER_FROM = 12;

/** Menu to pick an album. the filter field (from FILTER_FROM albums) and "New album…" stay on top, so neither scrolls away in a long list. `checked` ticks the albums that already hold the photo. */
export const AlbumPickerMenu = ({
    anchor,
    albums,
    checked,
    onPick,
    onNew,
    onClose,
}: {
    anchor: HTMLElement | null;
    albums: Album[] | undefined;
    checked?: (id: number) => boolean;
    onPick: (album: Album) => void;
    onNew: () => void;
    onClose: () => void;
}) => {
    const portalContainer = usePortalContainerRef();
    const [filter, setFilter] = useState("");
    const input = useRef<HTMLInputElement>(null);
    const filterable = (albums?.length ?? 0) >= FILTER_FROM;
    const shown = filterable ? albums?.filter((a) => a.name.toLowerCase().includes(filter.trim().toLowerCase())) : albums;
    return (
        <Menu
            anchorEl={anchor}
            open={!!anchor}
            onClose={onClose}
            container={portalContainer.current}
            // No dark-mode elevation tint: the sticky top part has the plain paper colour, so the tint would make it a different shade than the list.
            slotProps={{ paper: { sx: { backgroundImage: "none" } }, list: { sx: { pt: 0 } }, transition: { onEntered: () => input.current?.focus(), onExited: () => setFilter("") } }}
        >
            <Box sx={{ position: "sticky", top: 0, bgcolor: "background.paper", zIndex: 1, pt: 1 }}>
                {filterable && (
                    <Box sx={{ px: 2, pb: 1 }}>
                        <TextField
                            inputRef={input}
                            size="small"
                            fullWidth
                            placeholder="Filter albums"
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
                    New album…
                </MenuItem>
                <Divider />
            </Box>
            {shown?.map((a) => (
                <MenuItem key={a.id} selected={checked?.(a.id)} onClick={() => onPick(a)}>
                    {checked?.(a.id) ? "✓ " : ""}
                    {a.name}
                </MenuItem>
            ))}
        </Menu>
    );
};
