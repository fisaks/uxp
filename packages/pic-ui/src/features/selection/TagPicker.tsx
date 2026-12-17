import { Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useAddTagToPhotosMutation, useGetTagsQuery } from "../timeline/timeline.api";

/** Pick any number of existing tags and type new ones, then put them all on the selected photos in one go. */
export const TagPicker = ({ photoIds, onClose, onDone }: { photoIds: number[]; onClose: () => void; onDone: () => void }) => {
    const { data: tags } = useGetTagsQuery();
    const [addTags, { isLoading }] = useAddTagToPhotosMutation();
    const portalContainer = usePortalContainerRef();
    const [chosen, setChosen] = useState<string[]>([]);
    const [text, setText] = useState("");

    const has = (name: string) => chosen.some((c) => c.toLowerCase() === name.toLowerCase());
    const toggle = (name: string) => setChosen((c) => (has(name) ? c.filter((x) => x.toLowerCase() !== name.toLowerCase()) : [...c, name]));
    /** Takes comma separated names into the chosen list and returns the new list. */
    const commit = (value: string): string[] => {
        const next = [...chosen];
        for (const t of value
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean)) {
            if (!next.some((c) => c.toLowerCase() === t.toLowerCase())) next.push(t);
        }
        setChosen(next);
        setText("");
        return next;
    };
    const apply = async () => {
        const names = commit(text);
        if (!names.length) return;
        await addTags({ photoIds, names }).unwrap();
        onDone();
    };
    const existing = new Set(tags?.map((t) => t.name.toLowerCase()));
    const newOnes = chosen.filter((c) => !existing.has(c.toLowerCase()));

    return (
        <Dialog open onClose={onClose} fullWidth maxWidth="xs" container={portalContainer.current}>
            <DialogTitle>
                Tag {photoIds.length} photo{photoIds.length === 1 ? "" : "s"}
            </DialogTitle>
            <DialogContent>
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
                    {tags?.map((t) => (
                        <Chip
                            key={t.id}
                            label={t.name}
                            color={has(t.name) ? "primary" : "default"}
                            variant={has(t.name) ? "filled" : "outlined"}
                            onClick={() => toggle(t.name)}
                        />
                    ))}
                    {newOnes.map((n) => (
                        <Chip key={n} label={n} color="primary" onDelete={() => toggle(n)} />
                    ))}
                </Box>
                <TextField
                    fullWidth
                    size="small"
                    label="New tags (Enter or comma adds)"
                    value={text}
                    onChange={(e) => (e.target.value.includes(",") ? commit(e.target.value) : setText(e.target.value))}
                    onKeyDown={(e) => {
                        if (e.key === "Enter") {
                            e.preventDefault();
                            commit(text);
                        }
                    }}
                />
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Cancel</Button>
                <Button variant="contained" disabled={isLoading || (!chosen.length && !text.trim())} onClick={() => void apply()}>
                    Apply
                </Button>
            </DialogActions>
        </Dialog>
    );
};
