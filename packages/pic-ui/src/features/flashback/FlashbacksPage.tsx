import AddIcon from "@mui/icons-material/Add";
import {
    Alert,
    Box,
    Button,
    Card,
    CardActionArea,
    CardContent,
    CardMedia,
    Chip,
    CircularProgress,
    IconButton,
    TextField,
    Typography,
} from "@mui/material";
import { FlashbackSummary } from "@pic/common";
import { ConfirmDialog } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { useHighlightEntry } from "../highlight/useHighlightEntry";
import { ItemMenuButton, MenuEntry } from "../../common/ItemMenu";
import { PromptDialog } from "../../common/PromptDialog";
import {
    useCreateFlashbackMutation,
    useDeleteFlashbackMutation,
    useDuplicateFlashbackMutation,
    useGetFlashbacksQuery,
    useOpenFlashbackMutation,
    useRenameFlashbackMutation,
} from "./flashback.api";
import { formatDuration, openVidClip } from "./flashback.util";
import { FLASHBACK_LABEL } from "./useAddToFlashback";

/**
 * Every Flashback as a tile with its first photo. The field filters them by name; a name that none has can be made into a new one.
 * The active one (a badge) is where "Add to Flashback" puts photos; click another to change that. On a computer a click also opens the workbench.
 */
export const FlashbacksPage = () => {
    const navigate = useNavigate();
    const { data, isLoading, isError } = useGetFlashbacksQuery();
    const [open] = useOpenFlashbackMutation();
    const [create] = useCreateFlashbackMutation();
    const [remove] = useDeleteFlashbackMutation();
    const [rename] = useRenameFlashbackMutation();
    const [duplicate] = useDuplicateFlashbackMutation();
    const highlightEntry = useHighlightEntry("flashback");
    const [renaming, setRenaming] = useState<FlashbackSummary | null>(null);
    const [deleting, setDeleting] = useState<FlashbackSummary | null>(null);
    const [text, setText] = useState("");
    const name = text.trim();
    const needle = name.toLowerCase();
    const shown = data?.filter((f) => (f.name ?? "").toLowerCase().includes(needle));
    const canCreate = !!data && !!name && !data.some((f) => (f.name ?? "").toLowerCase() === needle);

    const choose = async (id: number) => {
        await open(id).unwrap();
        navigate("/flashback");
    };
    const start = async () => {
        if (!canCreate) return;
        setText("");
        await create(name).unwrap();
        navigate("/flashback");
    };
    const entries = (f: FlashbackSummary): MenuEntry[] => [
        highlightEntry(f.id),
        { label: "Rename…", onClick: () => setRenaming(f) },
        {
            label: "Copy as a new Flashback",
            onClick: () =>
                void duplicate(f.id)
                    .unwrap()
                    .then(() => navigate("/flashback")),
        },
        ...(f.vidClipId ? [{ label: "Open the video", onClick: () => openVidClip(f.vidClipId!) }] : []),
        { label: "Delete", color: "error" as const, onClick: () => setDeleting(f) },
    ];

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", my: 1 }}>
                <TextField
                    size="small"
                    placeholder="Filter or create Flashback"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void start()}
                    sx={{ flex: { xs: 1, sm: "0 1 320px" } }}
                />
                {canCreate && (
                    <>
                        <Button variant="contained" onClick={() => void start()} sx={{ display: { xs: "none", sm: "inline-flex" } }}>
                            Create
                        </Button>
                        <IconButton
                            color="primary"
                            aria-label={`Create the Flashback "${name}"`}
                            onClick={() => void start()}
                            sx={{ display: { xs: "inline-flex", sm: "none" } }}
                        >
                            <AddIcon />
                        </IconButton>
                    </>
                )}
            </Box>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The Flashbacks could not be loaded</Alert>}
            {data && !data.length && (
                <Alert severity="info">
                    No Flashbacks yet. Type a name above and press +, or use “Add to {FLASHBACK_LABEL}” on photos.
                </Alert>
            )}
            {data && !!data.length && !shown?.length && <Alert severity="info">No Flashback has that name. Press + to make it.</Alert>}
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, 1fr)", sm: "repeat(auto-fill, 160px)" }, gap: 1 }}>
                {shown?.map((f) => (
                    <Card key={f.id} sx={{ position: "relative", ...(f.active && { outline: "2px solid", outlineColor: "primary.main" }) }}>
                        <CardActionArea onClick={() => void choose(f.id)}>
                            {f.cover ? (
                                <CardMedia
                                    component="img"
                                    sx={{ aspectRatio: "1 / 1", height: "auto" }}
                                    image={apiUrl(`photos/${f.cover.id}/image/thumb?v=${f.cover.sha256}`)}
                                    alt=""
                                />
                            ) : (
                                <Box sx={{ aspectRatio: "1 / 1", bgcolor: "action.hover" }} />
                            )}
                            <CardContent sx={{ p: 1 }}>
                                <Typography noWrap>{f.name ?? FLASHBACK_LABEL}</Typography>
                                <Typography variant="caption" color="text.secondary">
                                    {f.photoCount} photos · {formatDuration(f.lengthSec)}
                                </Typography>
                                {f.vidClipId && (
                                    <Box sx={{ mt: 0.5 }}>
                                        <Chip
                                            size="small"
                                            variant="outlined"
                                            color={f.videoOutOfDate ? "warning" : "default"}
                                            label={f.videoOutOfDate ? "Video out of date" : "Video"}
                                        />
                                    </Box>
                                )}
                            </CardContent>
                        </CardActionArea>
                        {f.active && (
                            <Chip size="small" color="primary" label="Adding here" sx={{ position: "absolute", top: 4, left: 4 }} />
                        )}
                        <Box sx={{ position: "absolute", top: 4, right: 4 }}>
                            <ItemMenuButton
                                items={entries(f)}
                                label={`Menu for ${f.name ?? FLASHBACK_LABEL}`}
                                size="small"
                                sx={{ color: "common.white", bgcolor: "rgba(0,0,0,0.5)", "&:hover": { bgcolor: "rgba(0,0,0,0.7)" } }}
                            />
                        </Box>
                    </Card>
                ))}
            </Box>
            {renaming && (
                <PromptDialog
                    title={`Rename ${FLASHBACK_LABEL}`}
                    label="Name"
                    initial={renaming.name ?? ""}
                    btnConfirm="Rename"
                    onCancel={() => setRenaming(null)}
                    onSubmit={(newName) => {
                        void rename({ id: renaming.id, name: newName });
                        setRenaming(null);
                    }}
                />
            )}
            <ConfirmDialog
                open={!!deleting}
                title="Delete"
                confirmText={`Delete “${deleting?.name ?? FLASHBACK_LABEL}”? The video in Video stays.`}
                btnConfirm="Delete"
                onCancel={() => setDeleting(null)}
                onConfirm={() => {
                    const target = deleting!;
                    setDeleting(null);
                    void remove(target.id);
                }}
            />
        </Box>
    );
};
