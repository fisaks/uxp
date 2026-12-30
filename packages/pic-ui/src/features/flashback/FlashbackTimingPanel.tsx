import { Box, Button, TextField, Typography } from "@mui/material";
import { FlashbackDetail, FlashbackTiming } from "@pic/common";
import React, { useEffect, useState } from "react";
import { useUpdateFlashbackSettingsMutation } from "./flashback.api";
import { useUndo } from "../../common/UndoProvider";
import { formatDuration } from "./flashback.util";

const MIN_SLOT = 0.5;
const MAX_SLOT = 60;

const musicLine = (t: FlashbackTiming): string => {
    switch (t.music) {
        case "none":
            return "No music: silent video";
        case "ends-together":
            return "Music and photos end together";
        case "loops":
            return `Music starts over at ${t.loopPoints.map(formatDuration).join(", ")} and fades out from ${formatDuration(t.fadeStartSec ?? t.lengthSec)}`;
        case "fades":
            return `Music is cut and fades out from ${formatDuration(t.fadeStartSec ?? t.lengthSec)}`;
    }
};

/** Length, music and the one time every photo gets (empty = the music decides), and the button for new effects. */
export const FlashbackTimingPanel = ({ detail }: { detail: FlashbackDetail }) => {
    const { timing } = detail;
    // With two ovals the slot is shared by screens of two items each, not by the items.
    const pairs = detail.border?.shape === "oval2";
    const [update] = useUpdateFlashbackSettingsMutation();
    const showUndo = useUndo();
    const shown = detail.slotSec === null ? "" : String(detail.slotSec);
    const [text, setText] = useState(shown);
    useEffect(() => setText(shown), [shown]);
    const commit = () => {
        const value = text.trim() === "" ? null : Number(text.replace(",", "."));
        if (value !== null && !(value >= MIN_SLOT && value <= MAX_SLOT)) return setText(shown);
        if (value !== detail.slotSec) void update({ slotSec: value });
    };
    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <Typography variant="body2">
                {detail.items.length} photos{pairs && ` in ${timing.photoCount} pairs`} · {formatDuration(timing.lengthSec)} long
                {timing.music !== "none" && ` · music ${formatDuration(timing.musicSec)}`}
            </Typography>
            <Typography variant="caption" color="text.secondary">
                {musicLine(timing)}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                <TextField
                    size="small"
                    label={pairs ? "Seconds per pair" : "Seconds per photo"}
                    value={text}
                    placeholder={timing.autoSlotSec === null ? "auto" : `auto (${timing.autoSlotSec.toFixed(1)})`}
                    onChange={(e) => setText(e.target.value)}
                    onBlur={commit}
                    onKeyDown={(e) => e.key === "Enter" && commit()}
                    helperText={`Empty: the music decides. ${MIN_SLOT}-${MAX_SLOT}.`}
                    slotProps={{ htmlInput: { inputMode: "decimal" }, inputLabel: { shrink: true } }}
                    sx={{ flex: 1 }}
                />
                <Button
                    size="small"
                    onClick={() => {
                        const before = detail.seed;
                        void update({ reshuffle: true })
                            .unwrap()
                            .then(() => showUndo("Effects reshuffled", async () => void (await update({ seed: before }).unwrap())));
                    }}
                    sx={{ mt: 0.5 }}
                >
                    Reshuffle effects
                </Button>
            </Box>
        </Box>
    );
};
