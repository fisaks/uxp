import { Box } from "@mui/material";
import { TimelinePhoto } from "@pic/common";
import React, { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { apiUrl } from "../../api/pic-urls";

const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;
/** Above this zoom the original replaces the preview. */
const ORIGINAL_SCALE = 1.5;
const SLIDE_MS = 250;
const PREVIEW_PX = 3840;
const TAP_PX = 10;
const TAP_MS = 500;
const DOUBLE_TAP_MS = 300;
const SWIPE_START_PX = 8;
const SWIPE_FRACTION = 0.2;
const FLICK_PX_PER_MS = 0.5;

/** A photo, or (in a Flashback) a card: a drawn picture with its own URL, no photo behind it. */
export type ViewerPhoto = TimelinePhoto & { cardUrl?: string };

export const previewUrl = (photo: ViewerPhoto) => photo.cardUrl ?? apiUrl(`photos/${photo.id}/image/preview?v=${photo.sha256}`);

export type PhotoStageHandle = {
    /** Slide to the next (1) or previous (-1) photo with the same animation as a swipe. */
    slide: (direction: 1 | -1) => void;
    /** Keyboard zoom about the centre: multiply the zoom by the factor. */
    zoomBy: (factor: number) => void;
    /** Back to fit (`"fit"`) or to one image pixel per screen pixel (`"actual"`). */
    zoomReset: (to: "fit" | "actual") => void;
    /** Moves a zoomed photo; returns false (and does nothing) when it is not zoomed. */
    pan: (dx: number, dy: number) => boolean;
};

type Props = {
    photo?: ViewerPhoto;
    next?: ViewerPhoto;
    previous?: ViewerPhoto;
    onNext?: () => void;
    onPrevious?: () => void;
    /** A tap on the photo (not a double tap): the viewer shows or hides its bars. */
    onTap: () => void;
    /** Any pointer activity, keeps the bars visible. */
    onActivity: () => void;
    /** When set, a tap on the photo picks a spot (fractions of the shown photo) instead of showing the bars, and there is no double-tap zoom. */
    onPick?: (x: number, y: number) => void;
    /** An image shown instead of the current photo's preview (a throwaway look while the Adjust sliders move); the original does not load on top of it. */
    previewOverride?: string;
    /** Pixels kept free at the bottom (a panel over the photo): the photo is shown, centred and zoomed, in the rest. */
    bottomInset?: number;
    /** Drawn over the photo itself (the box of the shown image, so it moves and zooms with it). Fills its box; give it pointer events only when it is to be touched. */
    overlay?: React.ReactNode;
    /** A tool has the photo: swipe, zoom and taps are off (the overlay takes the pointer). */
    locked?: boolean;
};

type Pointer = { x: number; y: number };
type Gesture = {
    mode: "none" | "pending" | "swipe" | "pan" | "pinch";
    startX: number;
    startY: number;
    startTime: number;
    startTx: number;
    startTy: number;
    startScale: number;
    startDistance: number;
    startMidX: number;
    startMidY: number;
    moved: boolean;
};

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * The photo area of the viewer. The photo follows the finger or mouse while dragging sideways (the neighbours wait off screen),
 * pinch, wheel and double tap zoom, a zoomed photo is panned by dragging. Own pointer code, no library.
 */
export const PhotoStage = forwardRef<PhotoStageHandle, Props>(({ photo, next, previous, onNext, onPrevious, onTap, onActivity, onPick, previewOverride, bottomInset = 0, overlay, locked }, ref) => {
    const stageRef = useRef<HTMLDivElement>(null);
    const photoImgRef = useRef<HTMLImageElement>(null);
    const [scale, setScale] = useState(1);
    const [tx, setTx] = useState(0);
    const [ty, setTy] = useState(0);
    const [dragX, setDragX] = useState(0);
    const [animate, setAnimate] = useState(false);
    const [originalLoaded, setOriginalLoaded] = useState(false);
    // Where the shown image is inside the box that moves and zooms with it, for the overlay.
    const [imgBox, setImgBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
    const hasOverlay = !!overlay;
    useLayoutEffect(() => {
        const img = photoImgRef.current;
        if (!img || !hasOverlay) return setImgBox(null);
        const measure = () =>
            setImgBox((was) => {
                const box = { left: img.offsetLeft, top: img.offsetTop, width: img.offsetWidth, height: img.offsetHeight };
                return was && was.left === box.left && was.top === box.top && was.width === box.width && was.height === box.height ? was : box;
            });
        measure();
        img.addEventListener("load", measure);
        const observer = new ResizeObserver(measure);
        observer.observe(img);
        if (stageRef.current) observer.observe(stageRef.current);
        return () => {
            img.removeEventListener("load", measure);
            observer.disconnect();
        };
    }, [photo?.id, hasOverlay, previewOverride]);

    const pointers = useRef(new Map<number, Pointer>());
    const gesture = useRef<Gesture>({
        mode: "none",
        startX: 0,
        startY: 0,
        startTime: 0,
        startTx: 0,
        startTy: 0,
        startScale: 1,
        startDistance: 1,
        startMidX: 0,
        startMidY: 0,
        moved: false,
    });
    const sliding = useRef(false);
    const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
    const tapTimer = useRef<number | undefined>(undefined);
    // The newest values for the handlers (they are created per render but the timers outlive them).
    const live = useRef({ scale, tx, ty, onNext, onPrevious, onTap, onPick });
    live.current = { scale, tx, ty, onNext, onPrevious, onTap, onPick };

    // A new photo: back to the centre, no zoom, no animation (the neighbour that slid in is now the current one).
    useLayoutEffect(() => {
        setScale(1);
        setTx(0);
        setTy(0);
        setDragX(0);
        setAnimate(false);
        setOriginalLoaded(false);
        sliding.current = false;
    }, [photo?.id]);

    useLayoutEffect(() => () => window.clearTimeout(tapTimer.current), []);

    const size = () => {
        const el = stageRef.current;
        return { w: el?.clientWidth ?? 1, h: el?.clientHeight ?? 1 };
    };

    /** The size the preview is shown at when not zoomed (it is never enlarged, only shrunk to fit the stage). */
    const baseSize = () => {
        const { w, h } = size();
        const pw = photo?.width ?? w;
        const ph = photo?.height ?? h;
        const k = Math.min(1, PREVIEW_PX / Math.max(pw, ph));
        const fit = Math.min(1, w / (pw * k), h / (ph * k));
        return { w: pw * k * fit, h: ph * k * fit, photoW: pw };
    };

    /** Keeps a zoomed photo from being dragged away from the screen edges. */
    const clamp = useCallback(
        (s: number, x: number, y: number) => {
            const { w, h } = size();
            const base = baseSize();
            const maxX = Math.max(0, (base.w * s - w) / 2);
            const maxY = Math.max(0, (base.h * s - h) / 2);
            return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
        },
        [photo?.width, photo?.height]
    );

    /** Position of a client point relative to the centre of the stage (the origin of the zoom). */
    const fromCentre = (clientX: number, clientY: number) => {
        const r = stageRef.current?.getBoundingClientRect();
        return { x: clientX - (r ? r.left + r.width / 2 : 0), y: clientY - (r ? r.top + r.height / 2 : 0) };
    };

    const zoomTo = useCallback(
        (newScale: number, focalX: number, focalY: number, fromScale: number, fromTx: number, fromTy: number, shiftX = 0, shiftY = 0) => {
            const s = Math.min(MAX_SCALE, Math.max(1, newScale));
            if (s <= 1.001) {
                setScale(1);
                setTx(0);
                setTy(0);
                return;
            }
            const ratio = s / fromScale;
            const c = clamp(s, focalX + shiftX - (focalX - fromTx) * ratio, focalY + shiftY - (focalY - fromTy) * ratio);
            setScale(s);
            setTx(c.x);
            setTy(c.y);
        },
        [clamp]
    );

    const slide = useCallback((direction: 1 | -1) => {
        const go = direction === 1 ? live.current.onNext : live.current.onPrevious;
        if (!go || sliding.current) return;
        sliding.current = true;
        const ms = reducedMotion() ? 0 : SLIDE_MS;
        const { w } = { w: stageRef.current?.clientWidth ?? 1 };
        setAnimate(ms > 0);
        setDragX(direction === 1 ? -w : w);
        // The photo id changes when the move is done; the layout effect above then recentres without animation.
        window.setTimeout(() => {
            go();
            // Safety: if the move did not happen (the neighbour left), come back.
            window.setTimeout(() => {
                if (sliding.current) {
                    sliding.current = false;
                    setAnimate(false);
                    setDragX(0);
                }
            }, 300);
        }, ms);
    }, []);

    useImperativeHandle(
        ref,
        () => ({
            slide,
            zoomBy: (factor) => zoomTo(live.current.scale * factor, 0, 0, live.current.scale, live.current.tx, live.current.ty),
            zoomReset: (to) => {
                if (to === "fit") return zoomTo(1, 0, 0, 1, 0, 0);
                const b = baseSize();
                zoomTo(b.photoW / b.w, 0, 0, 1, 0, 0);
            },
            pan: (dx, dy) => {
                if (live.current.scale <= 1) return false;
                const c = clamp(live.current.scale, live.current.tx + dx, live.current.ty + dy);
                setTx(c.x);
                setTy(c.y);
                return true;
            },
        }),
        // baseSize reads the current photo and stage only
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [slide, zoomTo, clamp, photo?.width, photo?.height]
    );

    const startPan = (g: Gesture, p: Pointer) => {
        g.mode = live.current.scale > 1 ? "pan" : "pending";
        g.startX = p.x;
        g.startY = p.y;
        g.startTx = live.current.tx;
        g.startTy = live.current.ty;
        g.startTime = performance.now();
    };

    const onPointerDown = (e: React.PointerEvent) => {
        onActivity();
        if (sliding.current || locked) return;
        stageRef.current?.setPointerCapture(e.pointerId);
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const g = gesture.current;
        if (pointers.current.size === 1) {
            g.moved = false;
            g.startScale = live.current.scale;
            startPan(g, { x: e.clientX, y: e.clientY });
            setAnimate(false);
        } else if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            const mid = fromCentre((a.x + b.x) / 2, (a.y + b.y) / 2);
            g.mode = "pinch";
            g.moved = true;
            g.startScale = live.current.scale;
            g.startTx = live.current.tx;
            g.startTy = live.current.ty;
            g.startDistance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
            g.startMidX = mid.x;
            g.startMidY = mid.y;
            setDragX(0);
        }
    };

    const onPointerMove = (e: React.PointerEvent) => {
        const p = pointers.current.get(e.pointerId);
        if (!p) return;
        p.x = e.clientX;
        p.y = e.clientY;
        const g = gesture.current;
        if (g.mode === "pinch" && pointers.current.size >= 2) {
            const [a, b] = [...pointers.current.values()];
            const mid = fromCentre((a.x + b.x) / 2, (a.y + b.y) / 2);
            const s = (g.startScale * Math.hypot(a.x - b.x, a.y - b.y)) / g.startDistance;
            zoomTo(s, g.startMidX, g.startMidY, g.startScale, g.startTx, g.startTy, mid.x - g.startMidX, mid.y - g.startMidY);
            return;
        }
        const dx = e.clientX - g.startX;
        const dy = e.clientY - g.startY;
        if (Math.hypot(dx, dy) > TAP_PX) g.moved = true;
        if (g.mode === "pan") {
            const c = clamp(live.current.scale, g.startTx + dx, g.startTy + dy);
            setTx(c.x);
            setTy(c.y);
        } else if (g.mode === "pending" && Math.abs(dx) > SWIPE_START_PX && Math.abs(dx) > Math.abs(dy)) {
            g.mode = "swipe";
        }
        if (g.mode === "swipe") {
            // Nothing on that side: the photo gives way only a little.
            const blocked = dx > 0 ? !live.current.onPrevious : !live.current.onNext;
            setDragX(blocked ? dx / 4 : dx);
        }
    };

    const onPointerUp = (e: React.PointerEvent) => {
        if (!pointers.current.delete(e.pointerId)) return;
        const g = gesture.current;
        if (g.mode === "pinch") {
            if (pointers.current.size === 1) {
                // One finger left after a pinch: carry on as a pan from where it is.
                const rest = [...pointers.current.values()][0];
                g.mode = live.current.scale > 1 ? "pan" : "none";
                g.startX = rest.x;
                g.startY = rest.y;
                g.startTx = live.current.tx;
                g.startTy = live.current.ty;
            } else if (pointers.current.size === 0) {
                g.mode = "none";
                if (live.current.scale < 1.05) zoomTo(1, 0, 0, 1, 0, 0);
            }
            return;
        }
        if (pointers.current.size > 0) return;
        const dx = e.clientX - g.startX;
        const dt = Math.max(1, performance.now() - g.startTime);
        const mode = g.mode;
        g.mode = "none";
        if (mode === "swipe") {
            const w = size().w;
            const flick = Math.abs(dx) / dt > FLICK_PX_PER_MS && Math.abs(dx) > 30;
            if (dx < 0 && (dx < -w * SWIPE_FRACTION || flick) && live.current.onNext) slide(1);
            else if (dx > 0 && (dx > w * SWIPE_FRACTION || flick) && live.current.onPrevious) slide(-1);
            else {
                setAnimate(!reducedMotion());
                setDragX(0);
            }
        } else if (!g.moved && e.type === "pointerup" && dt < TAP_MS && live.current.onPick) {
            // Where the tap is on the photo itself, whatever the zoom: the image box is the photo as shown.
            const r = photoImgRef.current?.getBoundingClientRect();
            if (r && r.width > 0 && r.height > 0) {
                const x = (e.clientX - r.left) / r.width;
                const y = (e.clientY - r.top) / r.height;
                if (x >= 0 && x <= 1 && y >= 0 && y <= 1) live.current.onPick(x, y);
            }
        } else if (!g.moved && e.type === "pointerup" && dt < TAP_MS) {
            const now = performance.now();
            const last = lastTap.current;
            if (last && now - last.time < DOUBLE_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
                // Double tap: zoom in on the spot, or back out when already zoomed.
                window.clearTimeout(tapTimer.current);
                lastTap.current = null;
                const f = fromCentre(e.clientX, e.clientY);
                if (live.current.scale > 1.05) zoomTo(1, 0, 0, 1, 0, 0);
                else zoomTo(DOUBLE_TAP_SCALE, f.x, f.y, 1, 0, 0);
            } else {
                lastTap.current = { time: now, x: e.clientX, y: e.clientY };
                tapTimer.current = window.setTimeout(() => live.current.onTap(), DOUBLE_TAP_MS);
            }
        }
    };

    const onWheel = (e: React.WheelEvent) => {
        onActivity();
        if (locked) return;
        const f = fromCentre(e.clientX, e.clientY);
        const s = live.current.scale * Math.exp(-e.deltaY * 0.002);
        zoomTo(s, f.x, f.y, live.current.scale, live.current.tx, live.current.ty);
    };

    const slideSx = (offset: number) => ({
        position: "absolute",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        transform: `translate3d(calc(${dragX}px + ${offset * 100}%), 0, 0)`,
        transition: animate ? `transform ${SLIDE_MS}ms ease-out` : "none",
    });
    const imgStyle = { maxWidth: "100%", maxHeight: "100%", objectFit: "contain", userSelect: "none", WebkitUserDrag: "none" } as const;

    return (
        <Box
            ref={stageRef}
            sx={{ position: "absolute", inset: 0, bottom: bottomInset, overflow: "hidden", touchAction: "none", cursor: onPick ? "crosshair" : scale > 1 ? "grab" : "default" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
        >
            {previous && (
                <Box sx={slideSx(-1)}>
                    <img src={previewUrl(previous)} alt="" draggable={false} style={imgStyle} />
                </Box>
            )}
            {photo && (
                <Box sx={slideSx(0)}>
                    <Box
                        sx={{
                            position: "relative",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "100%",
                            height: "100%",
                            transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
                            transition: animate ? "transform 0.2s" : "none",
                        }}
                    >
                        <img ref={photoImgRef} key={photo.id} src={previewOverride ?? previewUrl(photo)} alt="" draggable={false} style={imgStyle} />
                        {scale > ORIGINAL_SCALE && !previewOverride && !photo.cardUrl && (
                            // The original loads on top of the preview; it stays hidden until it is there (and for formats a browser cannot show).
                            <img
                                src={apiUrl(`photos/${photo.id}/image/full?v=${photo.sha256}`)}
                                alt=""
                                draggable={false}
                                onLoad={() => setOriginalLoaded(true)}
                                style={{ ...imgStyle, position: "absolute", opacity: originalLoaded ? 1 : 0 }}
                            />
                        )}
                        {overlay && imgBox && (
                            <Box sx={{ position: "absolute", left: imgBox.left, top: imgBox.top, width: imgBox.width, height: imgBox.height }}>{overlay}</Box>
                        )}
                    </Box>
                </Box>
            )}
            {next && (
                <Box sx={slideSx(1)}>
                    <img src={previewUrl(next)} alt="" draggable={false} style={imgStyle} />
                </Box>
            )}
        </Box>
    );
});
PhotoStage.displayName = "PhotoStage";
