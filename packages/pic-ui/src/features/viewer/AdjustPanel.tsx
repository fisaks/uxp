import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import CheckIcon from "@mui/icons-material/Check";
import CompareIcon from "@mui/icons-material/Compare";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import UndoIcon from "@mui/icons-material/Undo";
import { Box, Button, ButtonProps, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Slider, Typography, useMediaQuery } from "@mui/material";
import { AdjustSettings } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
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

const TIPS: [string, string][] = [
    ["Start with Auto", "If the photo looks fine, stop. Most photos need little or nothing."],
    ["Small moves", "Good edits are barely noticeable. Past about 30 it usually looks fake. Hold: before compares with the original."],
    ["Brightness", "Raise it for dark photos (indoors, evening). Stop when faces look natural, not when every dark corner is visible. Dark scenes are allowed to stay dark."],
    ["Contrast", "Raise it a little if the photo looks flat or hazy (faded print, foggy day). Lower it if both shadows and bright areas are too harsh."],
    ["Warmth", "Towards cooler if skin looks yellow or orange (indoor light); towards warmer if the photo looks blue and cold (shade, snow). Check it against something that should be white or grey."],
    ["Sharpness", "Only for a slightly soft photo. Judge it at 100% (key 1). Bright outlines around edges mean too much."],
    ["Undo", "Nothing here changes the file. Undo (Ctrl+Z) and Reset always get back to the original."],
];

const AdjustTips = ({ onClose }: { onClose: () => void }) => {
    const portalContainer = usePortalContainerRef();
    return (
        <Dialog open onClose={onClose} container={portalContainer.current} disableEnforceFocus>
            <DialogTitle>Adjusting a photo</DialogTitle>
            <DialogContent>
                {TIPS.map(([title, text]) => (
                    <Box key={title} sx={{ mb: 1.5 }}>
                        <Typography variant="subtitle2">{title}</Typography>
                        <Typography variant="body2">{text}</Typography>
                    </Box>
                ))}
            </DialogContent>
            <DialogActions>
                <Button onClick={onClose}>Close</Button>
            </DialogActions>
        </Dialog>
    );
};

type Props = {
    photoId: number;
    /** What the photo has now. */
    saved: AdjustSettings | null;
    /** The image of the settings as they are now, or undefined while they are as saved. */
    onPreview: (url: string | undefined) => void;
    /**
     * Everything is saved and no preview is waiting: the viewer shows the real image of the saved settings instead of the throwaway one.
     * `version` is the photo's image version the last save answered (undefined when nothing was saved: the photo's own version holds).
     */
    onSaved: (version: string | undefined) => void;
    onDone: () => void;
};

const previewUrl = (photoId: number, s: AdjustSettings, big = false) => {
    const query = new URLSearchParams(Object.entries(s).filter(([, v]) => v).map(([k, v]) => [k, String(v)]));
    if (big) query.set("big", "true");
    return apiUrl(`photos/${photoId}/adjust/preview?${query}`);
};

const sameSettings = (a: AdjustSettings, b: AdjustSettings) => SLIDERS.every(({ key }) => (a[key] ?? 0) === (b[key] ?? 0));

/** The Adjust panel at the bottom of the viewer: sliders show a preview while they move and are saved when let go. The file is not changed. */
export const AdjustPanel = ({ photoId, saved, onPreview, onSaved, onDone }: Props) => {
    const [settings, setSettings] = useState<AdjustSettings>(saved ?? {});
    const [save] = useSetAdjustMutation();
    const [suggest, { isLoading: suggesting }] = useSuggestAdjustMutation();
    const touch = !useMediaQuery("(hover: hover) and (pointer: fine)");
    const [note, setNote] = useState<string | null>(null);
    const [tips, setTips] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout>>();

    useEffect(() => () => clearTimeout(timer.current), []);

    // Saves not finished yet, and whether a preview is waiting for its delay.
    const saving = useRef(0);
    const previewWaiting = useRef(false);
    // The viewer is to be moved to the real image once all is saved. A pause in a drag is not that: nothing is saved until the slider is let go.
    const unsettled = useRef(false);
    // The last save failed: the sliders are ahead of what is saved, so the throwaway image (of the sliders) stays.
    const failed = useRef(false);
    // The image version the last save answered.
    const version = useRef<string>();
    const settleIfIdle = () => {
        // Also not while the sliders differ from what is saved (a save that ends while the next slider is being dragged).
        if (unsettled.current && !saving.current && !previewWaiting.current && !failed.current && sameSettings(latest.current, savedNow.current)) {
            unsettled.current = false;
            onSaved(version.current);
        }
    };
    // The sliders as they are now, for Auto, which answers later: what was moved while it was asking must stay.
    const latest = useRef<AdjustSettings>(saved ?? {});
    const show = (next: AdjustSettings) => {
        latest.current = next;
        setSettings(next);
        clearTimeout(timer.current);
        previewWaiting.current = true;
        timer.current = setTimeout(() => {
            previewWaiting.current = false;
            onPreview(previewUrl(photoId, next));
            settleIfIdle();
        }, PREVIEW_DELAY_MS);
    };
    // What the settings were before each change that was saved; Undo goes back one step.
    const [history, setHistory] = useState<AdjustSettings[]>([]);
    // The settings as last saved (the sliders are ahead of them while dragging).
    const savedNow = useRef<AdjustSettings>(saved ?? {});
    // The saves go one at a time, in the order made: two in flight could finish the wrong way round and leave an older setting saved.
    const queue = useRef<Promise<unknown>>(Promise.resolve());
    const persist = (settingsToSave: AdjustSettings) => {
        const clean = Object.fromEntries(Object.entries(settingsToSave).filter(([, v]) => v)) as AdjustSettings;
        saving.current++;
        unsettled.current = true;
        queue.current = queue.current.then(() =>
            save({ id: photoId, settings: clean })
                .unwrap()
                .then((result) => {
                    version.current = result.version;
                    failed.current = false;
                })
                .catch(() => {
                    failed.current = true;
                    setNote("Could not save.");
                })
                .finally(() => {
                    saving.current--;
                    settleIfIdle();
                }),
        );
    };
    const commit = (next: AdjustSettings) => {
        setNote(null);
        const before = savedNow.current;
        // A click on a slider that did not move it (or a drag back to where it was) saves nothing, but the real image comes back.
        if (sameSettings(before, next)) {
            unsettled.current = true;
            settleIfIdle();
            return;
        }
        // Read now: the updater runs later, when `savedNow` is already the new value.
        setHistory((h) => [...h, before]);
        savedNow.current = next;
        persist(next);
    };
    const auto = () => {
        setNote(null);
        suggest(photoId)
            .unwrap()
            .then((suggested) => {
                // Nothing suggested: the brightness the user set stays.
                if (!suggested.brightness) return setNote("The photo looks fine as it is.");
                const next = { ...latest.current, brightness: suggested.brightness };
                show(next);
                commit(next);
            })
            .catch(() => setNote("Auto did not work."));
    };
    // Hold to see the photo without the adjustment, at the same size as the adjusted preview; let go to get the settings back.
    const showBefore = (before: boolean) => {
        clearTimeout(timer.current);
        previewWaiting.current = false;
        if (before) return onPreview(previewUrl(photoId, {}, true));
        // Letting go: the real image of the saved settings, or (a save still going, or failed) the throwaway one of the sliders until it is.
        unsettled.current = true;
        if (saving.current || failed.current) onPreview(previewUrl(photoId, settings));
        settleIfIdle();
    };
    const undo = () => {
        const previous = history[history.length - 1];
        if (!previous) return;
        setHistory((h) => h.slice(0, -1));
        savedNow.current = previous;
        show(previous);
        persist(previous);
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
                {/* No room for a text button on a mouse screen: the icon alone, at the left end. */}
                {!touch && (
                    <IconButton size="small" title="Tips" aria-label="Tips" sx={{ color: "common.white" }} onClick={() => setTips(true)}>
                        <InfoOutlinedIcon fontSize="small" />
                    </IconButton>
                )}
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
                {touch && <Action label="Tips" icon={<InfoOutlinedIcon />} touch onClick={() => setTips(true)} />}
                <Action label="Done" icon={<CheckIcon />} touch={touch} onClick={onDone} />
            </Box>
            {tips && <AdjustTips onClose={() => setTips(false)} />}
        </Box>
    );
};
