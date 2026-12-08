import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import { SubtitleCue } from "@vid/common";
import React, { useEffect, useMemo, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import { errorText } from "../../api/errorText";
import { sendSubtitleCues, sendSubtitleEdit } from "./subtitleActions";

type Props = { item: string; language: string; onEdited: () => void };

const clock = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = (seconds % 60).toFixed(1).padStart(4, "0");
    return `${m}:${s}`;
};

const failure = (rejected: unknown) => errorText(rejected instanceof Error && "error" in rejected ? { error: rejected.error } : rejected);

/** The text of every cue of a subtitle, searchable. A tap on a cue opens it for editing; the times are not touched. */
export const SubtitleEditTab: React.FC<Props> = ({ item, language, onEdited }) => {
    const [cues, setCues] = useState<SubtitleCue[]>();
    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState<number>();
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string>();

    useEffect(() => {
        setCues(undefined);
        setEditing(undefined);
        setError(undefined);
        sendSubtitleCues(item, language).then(setCues, (rejected) => {
            setCues([]);
            setError(failure(rejected));
        });
    }, [item, language]);

    const shown = useMemo(() => {
        const needle = search.trim().toLowerCase();
        return needle ? (cues ?? []).filter((cue) => cue.text.toLowerCase().includes(needle)) : (cues ?? []);
    }, [cues, search]);

    const save = (cue: SubtitleCue) => {
        setBusy(true);
        setError(undefined);
        sendSubtitleEdit({ item, language, edits: [{ index: cue.index, text }] })
            .then(
                () => {
                    setCues((all) => all?.map((c) => (c.index === cue.index ? { ...c, text } : c)));
                    setEditing(undefined);
                    onEdited();
                },
                (rejected) => setError(failure(rejected))
            )
            .finally(() => setBusy(false));
    };

    if (!cues) {
        return (
            <Box sx={{ display: "flex", justifyContent: "center", p: 3 }}>
                <CircularProgress />
            </Box>
        );
    }

    return (
        <Stack gap={1}>
            <TextField size="small" label="Search" value={search} onChange={(e) => setSearch(e.target.value)} fullWidth />
            {error && <Alert severity="error">{error}</Alert>}
            {shown.length === 0 && <Typography color="text.secondary">No lines.</Typography>}
            <Virtuoso
                style={{ height: "50vh" }}
                data={shown}
                computeItemKey={(_, cue) => cue.index}
                itemContent={(_, cue) => (
                    <Box
                        sx={{ py: 1, borderBottom: 1, borderColor: "divider", cursor: editing === cue.index ? "default" : "pointer" }}
                        onClick={() => {
                            if (editing === cue.index) return;
                            setEditing(cue.index);
                            setText(cue.text);
                        }}
                    >
                        <Typography variant="caption" color="text.secondary">
                            {clock(cue.start)}
                        </Typography>
                        {editing === cue.index ? (
                            <Stack gap={1} sx={{ mt: 0.5 }}>
                                <TextField
                                    multiline
                                    autoFocus
                                    fullWidth
                                    size="small"
                                    value={text}
                                    onChange={(e) => setText(e.target.value)}
                                />
                                <Stack direction="row" gap={1}>
                                    <Button
                                        size="small"
                                        variant="contained"
                                        disabled={busy || text.trim() === "" || text === cue.text}
                                        onClick={() => save(cue)}
                                    >
                                        Save
                                    </Button>
                                    <Button size="small" disabled={busy} onClick={() => setEditing(undefined)}>
                                        Cancel
                                    </Button>
                                </Stack>
                            </Stack>
                        ) : (
                            <Typography sx={{ whiteSpace: "pre-line" }}>{cue.text}</Typography>
                        )}
                    </Box>
                )}
            />
        </Stack>
    );
};
