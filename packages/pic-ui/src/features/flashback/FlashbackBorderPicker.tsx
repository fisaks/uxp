import { Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Switch, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { FlashbackBorder, FlashbackDetail, flashbackBorderKey } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { useUndo } from "../../common/UndoProvider";
import { useUpdateFlashbackSettingsMutation } from "./flashback.api";

const SHAPES: { shape: FlashbackBorder["shape"] | null; label: string }[] = [
    { shape: null, label: "No frame" },
    { shape: "rectangle", label: "Rectangle" },
    { shape: "round", label: "Round" },
    { shape: "oval", label: "Oval" },
    { shape: "oval2", label: "Two ovals" },
];

const shapeLabel = (shape: FlashbackBorder["shape"]) => SHAPES.find((s) => s.shape === shape)?.label ?? shape;

const nameOf = (border: FlashbackBorder | null) => (border ? `${shapeLabel(border.shape)}, ${border.material}${border.mat ? ", inner border" : ""}` : "No frame");

/** The frame on this Flashback's own first photo(s), drawn by the server. */
const BorderImage = ({ flashbackId, border, alt, v }: { flashbackId: number; border: FlashbackBorder | null; alt: string; v: string }) => (
    <Box
        component="img"
        src={apiUrl(`flashbacks/${flashbackId}/borders/${flashbackBorderKey(border)}/preview?v=${v}`)}
        alt={alt}
        loading="lazy"
        sx={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block", bgcolor: "black", borderRadius: 0.5 }}
    />
);

/** One compact row: a small picture of the current frame, its name and "Change", which opens a window with every shape on the Flashback's own photo. */
export const FlashbackBorderPicker = ({ detail }: { detail: FlashbackDetail }) => {
    const [update] = useUpdateFlashbackSettingsMutation();
    const showUndo = useUndo();
    const portalContainer = usePortalContainerRef();
    const [open, setOpen] = useState(false);
    const current = detail.border;
    // What the window shows while it is open; nothing is saved until OK. Starts from the current frame (wood with an inner border when there is none).
    const [shape, setShape] = useState<FlashbackBorder["shape"] | null>(null);
    const [material, setMaterial] = useState<FlashbackBorder["material"]>("wood");
    const [mat, setMat] = useState(true);
    const chosen: FlashbackBorder | null = shape ? { shape, material, mat } : null;
    // The pictures follow the photos they are drawn on (the first two) and how those are cut.
    const v = detail.items
        .flatMap((i) => (i.kind === "photo" ? [i.photoId] : []))
        .slice(0, 2)
        .map((id) => {
            const f = detail.framing.find((x) => x.photoId === id);
            return f ? `${id}.${f.fit ? "f" : ""}${f.focusX ?? ""}.${f.focusY ?? ""}` : String(id);
        })
        .join("-");

    const openDialog = () => {
        setShape(current?.shape ?? null);
        setMaterial(current?.material ?? "wood");
        setMat(current?.mat ?? true);
        setOpen(true);
    };

    const save = () => {
        setOpen(false);
        if (flashbackBorderKey(chosen) === flashbackBorderKey(current)) return;
        void update({ border: chosen })
            .unwrap()
            .then(() => showUndo(`Frame: ${nameOf(chosen)}`, async () => void (await update({ border: current }).unwrap())));
    };

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
                Frame
            </Typography>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box sx={{ width: 96, flexShrink: 0 }}>
                    <BorderImage flashbackId={detail.id} border={current} alt={nameOf(current)} v={v} />
                </Box>
                <Typography variant="body2" sx={{ flex: 1 }}>
                    {nameOf(current)}
                </Typography>
                <Button size="small" onClick={openDialog}>
                    Change
                </Button>
            </Box>
            <Dialog open={open} onClose={() => setOpen(false)} container={portalContainer.current} maxWidth="md" fullWidth>
                <DialogTitle>Frame</DialogTitle>
                <DialogContent
                    sx={{
                        // A slim scrollbar, like the rest of the page.
                        scrollbarWidth: "thin",
                        scrollbarColor: (theme) => `${theme.palette.action.disabled} transparent`,
                        "&::-webkit-scrollbar": { width: 6 },
                        "&::-webkit-scrollbar-thumb": { backgroundColor: (theme) => theme.palette.action.disabled, borderRadius: 3 },
                    }}
                >
                    <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 2, pb: 1.5 }}>
                        <ToggleButtonGroup size="small" exclusive value={material} onChange={(_, value: FlashbackBorder["material"] | null) => value && setMaterial(value)}>
                            <ToggleButton value="wood">Wood</ToggleButton>
                            <ToggleButton value="gold">Gold</ToggleButton>
                        </ToggleButtonGroup>
                        <FormControlLabel control={<Switch checked={mat} onChange={(e) => setMat(e.target.checked)} />} label="Border inside frame" />
                    </Box>
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 1.5 }}>
                        {SHAPES.map((s) => {
                            const border = s.shape ? { shape: s.shape, material, mat } : null;
                            const selected = s.shape === shape;
                            return (
                                <ButtonBase
                                    key={s.label}
                                    onClick={() => setShape(s.shape)}
                                    sx={{
                                        display: "flex",
                                        flexDirection: "column",
                                        alignItems: "stretch",
                                        gap: 0.5,
                                        p: 0.5,
                                        borderRadius: 1,
                                        border: 2,
                                        borderColor: selected ? "primary.main" : "transparent",
                                    }}
                                >
                                    <BorderImage flashbackId={detail.id} border={border} alt={s.label} v={v} />
                                    <Typography variant="body2" sx={{ textAlign: "center" }}>
                                        {s.label}
                                    </Typography>
                                </ButtonBase>
                            );
                        })}
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setOpen(false)}>Cancel</Button>
                    <Button variant="contained" onClick={save}>
                        OK
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};
