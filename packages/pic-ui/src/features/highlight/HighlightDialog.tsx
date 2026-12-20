import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, List, ListItem, ListItemButton, ListSubheader, TextField, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useGetAlbumsQuery, useGetTagsQuery } from "../timeline/timeline.api";
import { useGetFlashbacksQuery } from "../flashback/flashback.api";
import { selectHighlightItems } from "./highlightSelectors";
import { highlightAdded, highlightCleared, highlightColorSet, highlightRemoved, HighlightKind, HIGHLIGHT_PALETTE } from "./highlightSlice";

const SWATCH = 26;

const Swatch = ({ color, selected, onClick }: { color: string; selected?: boolean; onClick: () => void }) => (
    <Box
        component="button"
        type="button"
        aria-label={`Color ${color}`}
        onClick={onClick}
        sx={{
            width: SWATCH,
            height: SWATCH,
            borderRadius: "50%",
            bgcolor: color,
            cursor: "pointer",
            p: 0,
            flexShrink: 0,
            border: "2px solid",
            borderColor: selected ? "text.primary" : "transparent",
            outline: "1px solid rgba(128,128,128,0.5)",
        }}
    />
);

type Row = { kind: HighlightKind; id: number; name: string; count: number };

/** Pick the albums and tags to mark in the grid, each with its own color. Changes apply at once and are kept in this browser until switched off. */
export const HighlightDialog = ({ onClose }: { onClose: () => void }) => {
    const dispatch = useAppDispatch();
    const portalContainer = usePortalContainerRef();
    const items = useAppSelector(selectHighlightItems);
    const { data: albums } = useGetAlbumsQuery();
    const { data: tags } = useGetTagsQuery();
    const { data: flashbacks } = useGetFlashbacksQuery();
    const [filter, setFilter] = useState("");
    // The row whose palette is open.
    const [editing, setEditing] = useState<string | null>(null);

    const matches = (name: string) => name.toLowerCase().includes(filter.trim().toLowerCase());
    const section = (title: string, kind: HighlightKind, rows: Row[] | undefined) => {
        const shown = rows?.filter((r) => matches(r.name));
        if (!shown?.length) return null;
        return (
            <List dense disablePadding subheader={<ListSubheader sx={{ bgcolor: "background.paper", lineHeight: "32px" }}>{title}</ListSubheader>}>
                {shown.map((r) => {
                    const item = items.find((i) => i.kind === kind && i.id === r.id);
                    const key = `${kind}-${r.id}`;
                    return (
                        <React.Fragment key={key}>
                            <ListItem
                                disablePadding
                                secondaryAction={
                                    item && <Swatch color={item.color} selected={editing === key} onClick={() => setEditing(editing === key ? null : key)} />
                                }
                            >
                                <ListItemButton
                                    sx={{ py: 0.5 }}
                                    onClick={() => dispatch(item ? highlightRemoved({ kind, id: r.id }) : highlightAdded({ kind, id: r.id }))}
                                >
                                    <Checkbox edge="start" checked={!!item} tabIndex={-1} disableRipple />
                                    <Typography noWrap sx={{ flex: 1, minWidth: 0, pr: 4 }}>
                                        {r.name}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary" sx={{ pr: 4 }}>
                                        {r.count}
                                    </Typography>
                                </ListItemButton>
                            </ListItem>
                            {item && editing === key && (
                                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, px: 2, py: 1 }}>
                                    {HIGHLIGHT_PALETTE.map((c) => (
                                        <Swatch
                                            key={c}
                                            color={c}
                                            selected={c === item.color}
                                            onClick={() => {
                                                dispatch(highlightColorSet({ kind, id: r.id, color: c }));
                                                setEditing(null);
                                            }}
                                        />
                                    ))}
                                </Box>
                            )}
                        </React.Fragment>
                    );
                })}
            </List>
        );
    };

    const albumRows = albums?.map((a) => ({ kind: "album" as const, id: a.id, name: a.name, count: a.count }));
    const tagRows = tags?.map((t) => ({ kind: "tag" as const, id: t.id, name: t.name, count: t.count }));
    const flashbackRows = flashbacks?.map((f) => ({ kind: "flashback" as const, id: f.id, name: f.name ?? "Flashback", count: f.photoCount }));
    const nothing = albums && tags && flashbacks && !albums.length && !tags.length && !flashbacks.length;
    const noMatch = !nothing && !albumRows?.some((r) => matches(r.name)) && !tagRows?.some((r) => matches(r.name)) && !flashbackRows?.some((r) => matches(r.name));

    return (
        <Dialog open onClose={onClose} fullWidth maxWidth="xs" scroll="paper" container={portalContainer.current} slotProps={{ paper: { sx: { backgroundImage: "none" } } }}>
            <DialogTitle>Highlight albums, tags and Flashbacks</DialogTitle>
            <DialogContent dividers sx={(theme) => ({ p: 0, colorScheme: theme.palette.mode })}>
                <Box sx={{ position: "sticky", top: 0, zIndex: 2, bgcolor: "background.paper", p: 1.5 }}>
                    <TextField size="small" fullWidth placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
                </Box>
                {section("Albums", "album", albumRows)}
                {section("Tags", "tag", tagRows)}
                {section("Flashbacks", "flashback", flashbackRows)}
                {(nothing || noMatch) && (
                    <Typography color="text.secondary" sx={{ p: 2 }}>
                        {nothing ? "There are no albums, tags or Flashbacks yet." : "Nothing matches the filter."}
                    </Typography>
                )}
            </DialogContent>
            <DialogActions>
                <Button color="inherit" disabled={!items.length} onClick={() => dispatch(highlightCleared())}>
                    Turn all off
                </Button>
                <Button variant="contained" onClick={onClose}>
                    Done
                </Button>
            </DialogActions>
        </Dialog>
    );
};
