import StarIcon from "@mui/icons-material/Star";
import { Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, Typography } from "@mui/material";
import { FlashbackBackdrop, FlashbackBackdropId, FlashbackDetail, FlashbackSeason, FLASHBACK_BACKDROPS, flashbackBackdropFor, flashbackBackdropInfo, flashbackBackdropKey, suggestBackdrop } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { useUndo } from "../../common/UndoProvider";
import { useUpdateFlashbackSettingsMutation } from "./flashback.api";

const NAMES: Record<FlashbackBackdropId, string> = {
    snow: "Snow",
    aurora: "Northern lights",
    petals: "Blossom",
    dapple: "Dappled sunlight",
    fireflies: "Fireflies",
    leaves: "Autumn leaves",
    rain: "Rain",
    bokeh: "Warm lights",
    "wall-plaster": "Plaster wall",
    "wall-green": "Green wall",
    "wall-stripes": "Striped wall",
};
const SEASONS: { season: FlashbackSeason; label: string }[] = [
    { season: "winter", label: "Winter" },
    { season: "spring", label: "Spring" },
    { season: "summer", label: "Summer" },
    { season: "autumn", label: "Autumn" },
    { season: "any", label: "Any time" },
];

const nameOf = (backdrop: FlashbackBackdrop | null) => (backdrop ? `${NAMES[backdrop.id]}${backdrop.front && flashbackBackdropInfo(backdrop.id).falls ? ", in front of the frame" : ""}` : "No effect");

/** The effect around the Flashback's own frame, on its first photo(s), drawn by the server (a new picture may take a few seconds the first time). */
const BackdropImage = ({ flashbackId, backdrop, alt, v }: { flashbackId: number; backdrop: FlashbackBackdrop | null; alt: string; v: string }) => (
    <Box
        component="img"
        src={apiUrl(`flashbacks/${flashbackId}/backdrops/${flashbackBackdropKey(backdrop)}/preview?v=${v}`)}
        alt={alt}
        loading="lazy"
        sx={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block", bgcolor: "black", borderRadius: 0.5 }}
    />
);

/** One compact row under the frame: a small picture of the current effect, its name and "Change", which opens a window with the effects that fit the frame. Only with a frame. */
export const FlashbackBackdropPicker = ({ detail }: { detail: FlashbackDetail }) => {
    const [update] = useUpdateFlashbackSettingsMutation();
    const showUndo = useUndo();
    const portalContainer = usePortalContainerRef();
    const [open, setOpen] = useState(false);
    const border = detail.border;
    // What counts: a stored effect that does not fit the frame's shape is not used (and not shown as set).
    const current = flashbackBackdropFor(border, detail.backdrop);
    // What the window shows while it is open; nothing is saved until OK.
    const [id, setId] = useState<FlashbackBackdropId | null>(null);
    const [front, setFront] = useState(false);
    if (!border) return null;
    const chosen: FlashbackBackdrop | null = id ? { id, front } : null;
    const rectangle = border.shape === "rectangle";
    // The photos' season and its effect; when that effect does not fit the frame (a rectangle in spring or autumn), the one for mixed photos.
    const fromPhotos = suggestBackdrop(detail.photos.map((p) => p.takenAt));
    const suggestion = flashbackBackdropFor(border, { id: fromPhotos.id, front: false }) ? fromPhotos : suggestBackdrop([]);
    // The suggested season first.
    const seasons = [...SEASONS].sort((a, b) => Number(b.season === suggestion.season) - Number(a.season === suggestion.season));
    const v = [
        border.shape,
        border.material,
        border.mat,
        ...detail.items.flatMap((i) => (i.kind === "photo" ? [i.photoId] : [])).slice(0, 2).map((pid) => {
            const f = detail.framing.find((x) => x.photoId === pid);
            return f ? `${pid}.${f.fit ? "f" : ""}${f.focusX ?? ""}.${f.focusY ?? ""}` : String(pid);
        }),
    ].join("-");

    const openDialog = () => {
        setId(current?.id ?? null);
        setFront(current?.front ?? false);
        setOpen(true);
    };

    const save = () => {
        setOpen(false);
        const next = flashbackBackdropFor(border, chosen);
        if (flashbackBackdropKey(next) === flashbackBackdropKey(current)) return;
        void update({ backdrop: next })
            .unwrap()
            .then(() => showUndo(`Effect: ${nameOf(next)}`, async () => void (await update({ backdrop: detail.backdrop }).unwrap())));
    };

    const tile = (key: string, label: string, backdrop: FlashbackBackdrop | null, selected: boolean, onClick: () => void, star = false) => (
        <ButtonBase
            key={key}
            onClick={onClick}
            sx={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 0.5, p: 0.5, borderRadius: 1, border: 2, borderColor: selected ? "primary.main" : "transparent" }}
        >
            <BackdropImage flashbackId={detail.id} backdrop={backdrop} alt={label} v={v} />
            <Typography variant="body2" sx={{ textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center", gap: 0.5 }}>
                {label}
                {star && <StarIcon fontSize="inherit" color="warning" titleAccess="Suggested for these photos" />}
            </Typography>
        </ButtonBase>
    );
    const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 1.5 };

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
                Effect
            </Typography>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box sx={{ width: 96, flexShrink: 0 }}>
                    <BackdropImage flashbackId={detail.id} backdrop={current} alt={nameOf(current)} v={v} />
                </Box>
                <Typography variant="body2" sx={{ flex: 1 }}>
                    {nameOf(current)}
                </Typography>
                <Button size="small" onClick={openDialog}>
                    Change
                </Button>
            </Box>
            <Dialog open={open} onClose={() => setOpen(false)} container={portalContainer.current} maxWidth="md" fullWidth>
                <DialogTitle>Effect around the frame</DialogTitle>
                <DialogContent
                    sx={{
                        // A slim scrollbar, like the rest of the page.
                        scrollbarWidth: "thin",
                        scrollbarColor: (theme) => `${theme.palette.action.disabled} transparent`,
                        "&::-webkit-scrollbar": { width: 6 },
                        "&::-webkit-scrollbar-thumb": { backgroundColor: (theme) => theme.palette.action.disabled, borderRadius: 3 },
                    }}
                >
                    <Box sx={{ ...grid, pb: 1.5 }}>{tile("none", "None", null, id === null, () => setId(null))}</Box>
                    {seasons.map(({ season, label }) => {
                        const list = FLASHBACK_BACKDROPS.filter((b) => b.season === season && (!rectangle || b.rectangle));
                        if (!list.length) return null;
                        return (
                            <Box key={season} sx={{ pb: 1.5 }}>
                                <Typography variant="subtitle2" sx={{ pb: 0.5 }}>
                                    {label}
                                </Typography>
                                <Box sx={grid}>
                                    {list.map((b) =>
                                        tile(b.id, rectangle && b.falls ? `${NAMES[b.id]}, over the frame` : NAMES[b.id], { id: b.id, front: flashbackBackdropFor(border, { id: b.id, front: b.id === id && front })?.front ?? false }, b.id === id, () => {
                                            // The chosen one clicked again keeps its "In front of the frame".
                                            if (b.id === id) return;
                                            setId(b.id);
                                            // Snow on a rectangle has no room behind: always in front.
                                            setFront(rectangle && b.falls);
                                        }, b.id === suggestion.id),
                                    )}
                                </Box>
                            </Box>
                        );
                    })}
                </DialogContent>
                <DialogActions>
                    {/* In the footer so it stays in view however far the tiles are scrolled. */}
                    {id && flashbackBackdropInfo(id).falls && rectangle && (
                        <Typography variant="body2" color="text.secondary" sx={{ mr: "auto", ml: 1 }}>
                            Falls over the frame: there is no room behind it.
                        </Typography>
                    )}
                    {id && flashbackBackdropInfo(id).falls && !rectangle && (
                        <FormControlLabel control={<Switch checked={front} onChange={(e) => setFront(e.target.checked)} />} label="In front of the frame" sx={{ mr: "auto", ml: 1 }} />
                    )}
                    <Button onClick={() => setOpen(false)}>Cancel</Button>
                    <Button variant="contained" onClick={save}>
                        OK
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};
