import {
    Alert,
    Box,
    Button,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControlLabel,
    LinearProgress,
    Link,
    Radio,
    RadioGroup,
    Tooltip,
    ToggleButton,
    ToggleButtonGroup,
    Typography,
} from "@mui/material";
import { FlashbackDetail, FlashbackOutputHeight, FlashbackRenderMode, FlashbackRenderState } from "@pic/common";
import { ConfirmDialog, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useRef, useState } from "react";
import { apiUrl } from "../../api/pic-urls";
import { useAppDispatch, useAppSelector } from "../../hooks";
import {
    useCancelRenderMutation,
    useRenderWorkbenchMutation,
    useRestoreFlashbackPreviewMutation,
    useUpdateFlashbackSettingsMutation,
} from "./flashback.api";
import { errorCodeOf, openVidClip } from "./flashback.util";
import { renderStatesReceived, selectRender } from "./flashbackSlice";

const STATE_LABEL: Record<FlashbackRenderState["state"], string> = {
    queued: "Waiting for another render",
    preparing: "Getting photos and music ready",
    rendering: "Making the video",
    uploading: "Sending the video to Video",
    done: "Done",
    failed: "Failed",
    cancelled: "Cancelled",
};

const FOUR_K_LONG_SIDE = 3840;

/** The draft is 640 px wide: these show it at that size (1:1) and a little larger, only stretched by the browser. */
const DRAFT_WIDTH = 640;
const ENLARGE = [1, 1.5, 2];

const busy = (s?: FlashbackRenderState) => !!s && s.state !== "done" && s.state !== "failed" && s.state !== "cancelled";

/** The draft in a dialog at a chosen size. It carries on from where the small player was. */
const PreviewDialog = ({ src, start, onClose }: { src: string; start: { time: number; playing: boolean }; onClose: () => void }) => {
    const portalContainer = usePortalContainerRef();
    const video = useRef<HTMLVideoElement>(null);
    const [scale, setScale] = useState(1);
    return (
        <Dialog
            open
            onClose={onClose}
            container={portalContainer.current}
            maxWidth={false}
            slotProps={{ paper: { sx: { m: 1, maxWidth: "calc(100% - 16px)" } } }}
        >
            <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 1, alignItems: "center" }}>
                <video
                    ref={video}
                    src={src}
                    controls
                    autoPlay={start.playing}
                    onLoadedMetadata={(e) => (e.currentTarget.currentTime = start.time)}
                    style={{ width: DRAFT_WIDTH * scale, maxWidth: "100%", background: "#000" }}
                />
                <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}>
                    <ToggleButtonGroup size="small" exclusive value={scale} onChange={(_, v: number | null) => v && setScale(v)}>
                        {ENLARGE.map((v) => (
                            <ToggleButton key={v} value={v}>
                                {v === 1 ? "1:1" : `${v}×`}
                            </ToggleButton>
                        ))}
                    </ToggleButtonGroup>
                    <Button size="small" onClick={() => void video.current?.requestFullscreen()}>
                        Fullscreen
                    </Button>
                    <Button size="small" onClick={onClose}>
                        Close
                    </Button>
                </Box>
            </DialogContent>
        </Dialog>
    );
};

/** The state in words; a render that waits says how many are before it. */
const waitingText = (s: FlashbackRenderState): string => {
    if (s.state !== "queued") return STATE_LABEL[s.state];
    if (s.ahead) return `Waiting: ${s.ahead} ${s.ahead === 1 ? "render" : "renders"} ahead`;
    if (s.afterStep) return "Waiting for the current step of another render";
    return STATE_LABEL.queued;
};

const Progress = ({ s, onCancel }: { s: FlashbackRenderState; onCancel: () => void }) => (
    <Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>
                {s.cancelling ? "Cancelling after this step…" : waitingText(s)}
                {!s.cancelling && (s.state === "rendering" || s.state === "uploading") && ` ${Math.round(s.percent)} %`}
            </Typography>
            {/* Not while the video is being sent to Video: that is nearly done. */}
            {s.state !== "uploading" && !s.cancelling && (
                <Button size="small" color="inherit" onClick={onCancel}>
                    Cancel
                </Button>
            )}
        </Box>
        <LinearProgress variant={s.state === "rendering" || s.state === "uploading" ? "determinate" : "indeterminate"} value={s.percent} />
    </Box>
);

const Outcome = ({ s }: { s: FlashbackRenderState }) => (
    <>
        {s.state === "cancelled" && (
            <Typography variant="caption" color="text.secondary">
                Cancelled
            </Typography>
        )}
        {s.state === "failed" && <Alert severity="error">The render failed{s.errorCode ? ` (${s.errorCode})` : ""}</Alert>}
        {s.state === "done" && !!s.warnings?.length && (
            <Alert severity="warning">{s.warnings.length} photo(s) could not be read; their frame is gray.</Alert>
        )}
    </>
);

/** Preview (a small draft, played here) and Render (the real video, sent to Video), with their progress. */
/** Keys P (Preview) and Shift+R (Render…) are left alone in a text field, a dialog or a menu. */
const keyIsFree = (e: KeyboardEvent) =>
    !e
        .composedPath()
        .some(
            (n) =>
                n instanceof HTMLElement &&
                (n.isContentEditable ||
                    /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) ||
                    n.matches('[role="dialog"], [role="menu"], [role="listbox"]'))
        );

export const FlashbackRenderPanel = ({ detail, shortcuts }: { detail: FlashbackDetail; shortcuts: boolean }) => {
    const dispatch = useAppDispatch();
    const [start] = useRenderWorkbenchMutation();
    const [update] = useUpdateFlashbackSettingsMutation();
    const draft = useAppSelector((root) => selectRender(root, detail.id, "draft"));
    const full = useAppSelector((root) => selectRender(root, detail.id, "full"));
    const [dialog, setDialog] = useState(false);
    const [height, setHeight] = useState<FlashbackOutputHeight>(detail.outputHeight);
    const [error, setError] = useState<string>();
    const inline = useRef<HTMLVideoElement>(null);
    const [enlarged, setEnlarged] = useState<{ time: number; playing: boolean } | null>(null);
    // A new draft has the same address as the old one: the stamp makes the player load it again.
    const [stamp, setStamp] = useState(0);
    useEffect(() => {
        if (draft?.state === "done") setStamp(Date.now());
    }, [draft?.state]);

    const [restore] = useRestoreFlashbackPreviewMutation();
    const [restoring, setRestoring] = useState(false);
    const [cancel] = useCancelRenderMutation();
    const stop = (mode: FlashbackRenderMode) =>
        void cancel({ id: detail.id, mode })
            .unwrap()
            .then((state) => dispatch(renderStatesReceived([state])))
            .catch((e) => setError(errorCodeOf(e) ?? "ERROR"));
    const begin = async (mode: FlashbackRenderMode) => {
        setError(undefined);
        try {
            if (mode === "full" && height !== detail.outputHeight) await update({ outputHeight: height }).unwrap();
            dispatch(renderStatesReceived([await start(mode).unwrap()]));
        } catch (e) {
            setError(errorCodeOf(e) ?? "ERROR");
        }
    };

    const tooSmall = detail.photos.filter(
        (p) => p.width !== null && p.height !== null && Math.max(p.width, p.height) < FOUR_K_LONG_SIDE
    ).length;
    const mostSmall = detail.photos.length > 0 && tooSmall > detail.photos.length / 2;
    const portalContainer = usePortalContainerRef();
    const previewSrc = apiUrl(`flashback/${detail.id}/preview.mp4?v=${stamp}`);
    const noPhotos = !detail.photos.length;

    const openRender = () => {
        setHeight(detail.outputHeight);
        setDialog(true);
    };
    // P makes the preview and Shift+R opens Render…, as the buttons do (the page turns `shortcuts` off while the viewer is open).
    const keyAction = useRef<(key: string) => void>(() => undefined);
    keyAction.current = (key) => {
        if (key === "p" && !noPhotos && !busy(draft)) void begin("draft");
        if (key === "r" && !noPhotos && !busy(full)) openRender();
    };
    const keysOn = shortcuts && !dialog && !enlarged;
    useEffect(() => {
        if (!keysOn) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
            const key = e.key.toLowerCase();
            if (!((key === "p" && !e.shiftKey) || (key === "r" && e.shiftKey)) || !keyIsFree(e)) return;
            e.preventDefault();
            keyAction.current(key);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [keysOn]);

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
            {error && (
                <Alert severity="error" onClose={() => setError(undefined)}>
                    That did not start ({error})
                </Alert>
            )}
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                {/* The span lets the tooltip show on a disabled button too. */}
                <Tooltip title="Shortcut: P" slotProps={{ popper: { container: portalContainer.current } }}>
                    <span>
                        <Button variant="outlined" disabled={noPhotos || busy(draft)} onClick={() => void begin("draft")}>
                            Preview
                        </Button>
                    </span>
                </Tooltip>
                <Tooltip title="Shortcut: Shift+R" slotProps={{ popper: { container: portalContainer.current } }}>
                    <span>
                        <Button variant="contained" disabled={noPhotos || busy(full)} onClick={openRender}>
                            Render…
                        </Button>
                    </span>
                </Tooltip>
                {detail.preview.available && detail.preview.outOfDate && (
                    <Chip size="small" color="warning" label="Preview is out of date" />
                )}
                {detail.preview.restorable && (
                    <Tooltip
                        title="Puts the photos, music, seconds per photo and effects back to what the preview was made from"
                        slotProps={{ popper: { container: portalContainer.current } }}
                    >
                        <Button size="small" color="inherit" onClick={() => setRestoring(true)}>
                            Undo changes
                        </Button>
                    </Tooltip>
                )}
            </Box>
            {draft && busy(draft) && <Progress s={draft} onCancel={() => stop("draft")} />}
            {draft && <Outcome s={draft} />}
            {detail.preview.available && (
                <>
                    <video
                        ref={inline}
                        key={stamp}
                        src={previewSrc}
                        controls
                        preload="metadata"
                        style={{ width: "100%", background: "#000" }}
                    />
                    <Box>
                        <Button
                            size="small"
                            onClick={() => {
                                const v = inline.current;
                                setEnlarged({ time: v?.currentTime ?? 0, playing: !!v && !v.paused });
                                v?.pause();
                            }}
                        >
                            Enlarge
                        </Button>
                    </Box>
                    {enlarged && <PreviewDialog src={previewSrc} start={enlarged} onClose={() => setEnlarged(null)} />}
                </>
            )}
            {full && busy(full) && <Progress s={full} onCancel={() => stop("full")} />}
            {full && <Outcome s={full} />}
            {detail.video && (
                <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
                    <Typography variant="body2">
                        <Link component="button" onClick={() => openVidClip(detail.video!.clipId)}>
                            Open the video in Video
                        </Link>
                    </Typography>
                    {detail.video.outOfDate && <Chip size="small" color="warning" label="Video is out of date" />}
                    {!detail.video.checked && <Chip size="small" label="Video could not be checked" />}
                </Box>
            )}
            <Dialog open={dialog} onClose={() => setDialog(false)} container={portalContainer.current} fullWidth maxWidth="xs">
                <DialogTitle>Render video</DialogTitle>
                <DialogContent>
                    <RadioGroup value={height} onChange={(e) => setHeight(Number(e.target.value) as FlashbackOutputHeight)}>
                        <FormControlLabel value={1080} control={<Radio />} label="1080p (recommended)" />
                        <FormControlLabel value={2160} control={<Radio />} label="4K" />
                    </RadioGroup>
                    {height === 2160 && (
                        <Alert severity="warning" sx={{ mt: 1 }}>
                            4K takes much longer (about 3.6 times) and the file is about 2.8 times bigger.
                        </Alert>
                    )}
                    {height === 2160 && mostSmall && (
                        <Alert severity="warning" sx={{ mt: 1 }}>
                            Most of the photos are smaller than the 4K frame ({tooSmall} of {detail.photos.length}). They would only be
                            enlarged, so 4K gives no extra detail.
                        </Alert>
                    )}
                    {detail.video && (
                        <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                            The earlier video in Video is replaced.
                        </Typography>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button color="inherit" onClick={() => setDialog(false)}>
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={() => {
                            setDialog(false);
                            void begin("full");
                        }}
                    >
                        Render
                    </Button>
                </DialogActions>
            </Dialog>
            <ConfirmDialog
                open={restoring}
                title="Undo changes"
                confirmText="Go back to what the last preview was made from? The changes since then are thrown away: photos and their order, music, seconds per photo, effects and quality."
                btnConfirm="Undo changes"
                onCancel={() => setRestoring(false)}
                onConfirm={() => {
                    setRestoring(false);
                    void restore()
                        .unwrap()
                        .catch((e) => setError(errorCodeOf(e) ?? "ERROR"));
                }}
            />
        </Box>
    );
};
