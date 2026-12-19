import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import CheckIcon from "@mui/icons-material/Check";
import CompareIcon from "@mui/icons-material/Compare";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import UndoIcon from "@mui/icons-material/Undo";
import { Box, Button, ButtonProps, IconButton, Slider, Typography, useMediaQuery } from "@mui/material";
import { AdjustSettings } from "@pic/common";
import React, { useEffect, useRef, useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { useSetAdjustMutation, useSuggestAdjustMutation } from "../timeline/timeline.api";

const SLIDERS = [
    { key: "brightness", label: "Brightness", min: -100 },
    { key: "contrast", label: "Contrast", min: -100 },
    { key: "warmth", label: "Warmth", min: -100 },
    { key: "sharpness", label: "Sharpness", min: 0 },
] as const;

/** The height the panel takes at the bottom of the viewer: the photo is kept above it. */
export const ADJUST_PANEL_HEIGHT = 190;

/** How long the sliders rest before the preview is asked for (each one is a render on the server). */
const PREVIEW_DELAY_MS = 150;

/** A text button with a mouse, an icon button on a touch screen where the text does not fit. */
const Action = ({ label, touchLabel, icon, touch, sx, ...rest }: { label: string; touchLabel?: string; icon: React.ReactNode; touch: boolean } & ButtonProps) =>
    touch ? (
        <IconButton
            size="small"
            aria-label={label}
            sx={{ color: "common.white", flexDirection: "column", borderRadius: 1, py: 0.25, "&.Mui-disabled": { color: "grey.700" }, ...sx }}
            {...rest}
        >
            {icon}
            {/* Very thin small text under the icon. */}
            <Typography component="span" sx={{ fontSize: 10, fontWeight: 200, lineHeight: 1.1, color: "inherit" }}>
                {touchLabel ?? label}
            </Typography>
        </IconButton>
    ) : (
        <Button size="small" sx={sx} {...rest}>
            {label}
        </Button>
    );

type Props = {
    photoId: number;
    /** What the photo has now. */
    saved: AdjustSettings | null;
    /** The image of the settings as they are now, or undefined while they are as saved. */
    onPreview: (url: string | undefined) => void;
    onDone: () => void;
};

const previewUrl = (photoId: number, s: AdjustSettings) => {
    const query = new URLSearchParams(Object.entries(s).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
    return apiUrl(`photos/${photoId}/adjust/preview?${query}`);
};

/** The Adjust panel at the bottom of the viewer: sliders show a preview while they move and are saved when let go. The file is not changed. */
export const AdjustPanel = ({ photoId, saved, onPreview, onDone }: Props) => {
    const [settings, setSettings] = useState<AdjustSettings>(saved ?? {});
    const [save] = useSetAdjustMutation();
    const [suggest, { isLoading: suggesting }] = useSuggestAdjustMutation();
    const touch = !useMediaQuery("(hover: hover) and (pointer: fine)");
    const [note, setNote] = useState<string | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>();

    useEffect(() => () => clearTimeout(timer.current), []);

    const show = (next: AdjustSettings) => {
        setSettings(next);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => onPreview(previewUrl(photoId, next)), PREVIEW_DELAY_MS);
    };
    // What the settings were before each change that was saved; Undo goes back one step.
    const [history, setHistory] = useState<AdjustSettings[]>([]);
    // The settings as last saved (the sliders are ahead of them while dragging).
    const savedNow = useRef<AdjustSettings>(saved ?? {});
    const commit = (next: AdjustSettings) => {
        setNote(null);
        const before = savedNow.current;
        // A click on a slider that did not move it changes nothing.
        if (SLIDERS.every(({ key }) => (before[key] ?? 0) === (next[key] ?? 0))) return;
        // Read now: the updater runs later, when `savedNow` is already the new value.
        setHistory((h) => [...h, before]);
        savedNow.current = next;
        const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v)) as AdjustSettings;
        void save({ id: photoId, settings: clean })
            .unwrap()
            .catch(() => setNote("Could not save."));
    };
    const auto = () => {
        setNote(null);
        suggest(photoId)
            .unwrap()
            .then((suggested) => {
                const next = { ...settings, brightness: suggested.brightness ?? 0 };
                show(next);
                commit(next);
                if (!suggested.brightness) setNote("The photo looks fine as it is.");
            })
            .catch(() => setNote("Auto did not work."));
    };
    // Hold to see the photo without the adjustment, at the same size as the adjusted preview; let go to get the settings back.
    const showBefore = (before: boolean) => {
        clearTimeout(timer.current);
        onPreview(previewUrl(photoId, before ? {} : settings));
    };
    const undo = () => {
        const previous = history[history.length - 1];
        if (!previous) return;
        setHistory((h) => h.slice(0, -1));
        savedNow.current = previous;
        show(previous);
        const clean = Object.fromEntries(Object.entries(previous).filter(([, v]) => v)) as AdjustSettings;
        void save({ id: photoId, settings: clean })
            .unwrap()
            .catch(() => setNote("Could not save."));
    };
    // Ctrl+Z, also while a slider has the focus.
    const undoRef = useRef(undo);
    undoRef.current = undo;
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                e.preventDefault();
                undoRef.current();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);
    const reset = () => {
        show({});
        commit({});
    };

    return (
        <Box
            sx={{
                position: "absolute",
                bottom: 8,
                left: "50%",
                transform: "translateX(-50%)",
                width: "92%",
                maxWidth: 480,
                px: 2,
                py: 0.5,
                borderRadius: 2,
                bgcolor: "rgba(0,0,0,0.75)",
                color: "common.white",
            }}
        >
            {SLIDERS.map(({ key, label, min }) => (
                <Box key={key} sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                    <Typography variant="body2" sx={{ width: 90 }}>
                        {label}
                    </Typography>
                    <Slider
                        size="small"
                        min={min}
                        max={100}
                        step={1}
                        value={settings[key] ?? 0}
                        valueLabelDisplay="auto"
                        sx={{ color: "common.white", flex: 1 }}
                        onChange={(_e, v) => show({ ...settings, [key]: v as number })}
                        onChangeCommitted={(_e, v) => commit({ ...settings, [key]: v as number })}
                    />
                    <Typography variant="body2" sx={{ width: 32, textAlign: "right" }}>
                        {settings[key] ?? 0}
                    </Typography>
                </Box>
            ))}
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                {note ? (
                    <Typography variant="caption" sx={{ flex: "1 1 100%", color: "warning.light" }}>
                        {note}
                    </Typography>
                ) : (
                    <Box sx={{ flex: 1 }} />
                )}
                <Action
                    label="Hold: before"
                    touchLabel="Before"
                    icon={<CompareIcon />}
                    touch={touch}
                    disabled={!Object.values(settings).some(Boolean)}
                    sx={{ touchAction: "none", userSelect: "none" }}
                    onPointerDown={() => showBefore(true)}
                    onPointerUp={() => showBefore(false)}
                    onPointerLeave={(e) => e.buttons && showBefore(false)}
                    onPointerCancel={() => showBefore(false)}
                    onContextMenu={(e) => e.preventDefault()}
                />
                <Action label="Auto" icon={<AutoFixHighIcon />} touch={touch} disabled={suggesting} onClick={auto} />
                <Action label="Undo" icon={<UndoIcon />} touch={touch} disabled={!history.length} onClick={undo} />
                <Action label="Reset" icon={<RestartAltIcon />} touch={touch} disabled={!Object.values(settings).some(Boolean)} onClick={reset} />
                <Action label="Done" icon={<CheckIcon />} touch={touch} onClick={onDone} />
            </Box>
        </Box>
    );
};
