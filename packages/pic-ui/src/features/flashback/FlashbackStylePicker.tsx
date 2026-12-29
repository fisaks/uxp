import { Box, Button, ButtonBase, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { FLASHBACK_STYLES, FlashbackDetail, FlashbackStyleId } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { useUndo } from "../../common/UndoProvider";
import { useUpdateFlashbackSettingsMutation } from "./flashback.api";

/** The look used when the Flashback has no style of its own (the same as `DEFAULT_STYLE` in pic-bff). */
const DEFAULT_STYLE_ID: FlashbackStyleId = "classic";

const labelOf = (id: FlashbackStyleId) => FLASHBACK_STYLES.find((s) => s.id === id)?.label ?? id;

/** The picture of a style drawn by the server on this Flashback's own content (its first card text or name, its first photo). */
const previewUrl = (flashbackId: number, style: FlashbackStyleId, v: string) => apiUrl(`flashbacks/${flashbackId}/styles/${style}/preview?v=${v}`);

const StyleImage = ({ flashbackId, style, alt, v }: { flashbackId: number; style: FlashbackStyleId; alt: string; v: string }) => (
    <Box component="img" src={previewUrl(flashbackId, style, v)} alt={alt} loading="lazy" sx={{ width: "100%", aspectRatio: "16 / 9", objectFit: "cover", display: "block", bgcolor: "black", borderRadius: 0.5 }} />
);

/** One compact row: a small picture of the current style, its name and "Change", which opens a window with every style on the Flashback's own content. */
export const FlashbackStylePicker = ({ detail }: { detail: FlashbackDetail }) => {
    const [update] = useUpdateFlashbackSettingsMutation();
    const showUndo = useUndo();
    const portalContainer = usePortalContainerRef();
    const [open, setOpen] = useState(false);
    const current = detail.style ?? DEFAULT_STYLE_ID;
    // The picture follows the content it is drawn on (first card text, first photo), so a changed card or order gives a new picture.
    const first = detail.items[0];
    const v = first ? (first.kind === "card" ? first.version : String(first.photoId)) : "";

    const pick = (style: FlashbackStyleId) => {
        setOpen(false);
        if (style === current) return;
        const before = detail.style;
        void update({ style })
            .unwrap()
            .then(() => showUndo(`Style: ${labelOf(style)}`, async () => void (await update({ style: before }).unwrap())));
    };

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
            <Typography variant="caption" color="text.secondary">
                Look of the cards and text
            </Typography>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box sx={{ width: 96, flexShrink: 0 }}>
                    <StyleImage flashbackId={detail.id} style={current} alt={labelOf(current)} v={v} />
                </Box>
                <Typography variant="body2" sx={{ flex: 1 }}>
                    {labelOf(current)}
                </Typography>
                <Button size="small" onClick={() => setOpen(true)}>
                    Change
                </Button>
            </Box>
            <Dialog open={open} onClose={() => setOpen(false)} container={portalContainer.current} maxWidth="md" fullWidth>
                <DialogTitle>Look of the cards and text</DialogTitle>
                <DialogContent>
                    <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))", gap: 1.5, pt: 0.5 }}>
                        {FLASHBACK_STYLES.map((s) => (
                            <ButtonBase
                                key={s.id}
                                onClick={() => pick(s.id)}
                                sx={{
                                    display: "flex",
                                    flexDirection: "column",
                                    alignItems: "stretch",
                                    gap: 0.5,
                                    p: 0.5,
                                    borderRadius: 1,
                                    border: 2,
                                    borderColor: s.id === current ? "primary.main" : "transparent",
                                }}
                            >
                                <StyleImage flashbackId={detail.id} style={s.id} alt={s.label} v={v} />
                                <Typography variant="body2" sx={{ textAlign: "center" }}>
                                    {s.label}
                                </Typography>
                            </ButtonBase>
                        ))}
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setOpen(false)}>Close</Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};
