import { Box, Button, Snackbar } from "@mui/material";
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useCastOffset } from "../features/cast/useCastOffset";

const HIDE_MS = 6000;
const TICK_MS = 50;

type Undo = { message: string; undo: () => Promise<unknown> | void };

const UndoContext = createContext<(message: string, undo: Undo["undo"]) => void>(() => undefined);

const DismissContext = createContext<() => void>(() => undefined);

/** Closes the Undo at once; the selection bar does it when it opens, since both live at the bottom of the screen. */
export const useDismissUndo = () => useContext(DismissContext);

/** `showUndo("Removed 5", undoFn)` after an action ran: shows the message with an Undo button for a few seconds; Undo calls `undoFn` (the opposite request). A new one replaces the old. */
export const useUndo = () => useContext(UndoContext);

/** Mounted once for the app, so the snackbar survives leaving the page that did the action. */
export const UndoProvider = ({ children }: { children: ReactNode }) => {
    const [current, setCurrent] = useState<Undo | null>(null);
    const castOffset = useCastOffset();
    const [open, setOpen] = useState(false);
    // One clock drives both the bar and the closing, so they cannot disagree. Hovering pauses it.
    const [remaining, setRemaining] = useState(HIDE_MS);
    const paused = useRef(false);

    const show = useCallback((message: string, undo: Undo["undo"]) => {
        setCurrent({ message, undo });
        setRemaining(HIDE_MS);
        paused.current = false; // a snackbar that closed under the pointer never got its mouseleave
        setOpen(true);
    }, []);
    const value = useMemo(() => show, [show]);
    const dismiss = useCallback(() => setOpen(false), []);

    useEffect(() => {
        if (!open) return;
        const timer = window.setInterval(() => {
            if (!paused.current) setRemaining((r) => r - TICK_MS);
        }, TICK_MS);
        return () => window.clearInterval(timer);
    }, [open, current]);
    useEffect(() => {
        if (open && remaining <= 0) setOpen(false);
    }, [open, remaining]);

    // Ctrl+Z (⌘Z) does what the Undo button does while it is showing. Text fields and the viewer's own Ctrl+Z (red eye, Adjust) keep theirs.
    const currentRef = useRef(current);
    currentRef.current = current;
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "z") return;
            // The page is in a shadow root, so the event's own target is the host: ask for the real one.
            const target = e.composedPath()[0];
            if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
            // After the other listeners had their turn: the viewer's red-eye Ctrl+Z marks the event handled, and it listens later than this.
            window.setTimeout(() => {
                if (e.defaultPrevented) return;
                setOpen(false);
                void Promise.resolve(currentRef.current?.undo()).catch(() => undefined);
            }, 0);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open]);

    return (
        <UndoContext.Provider value={value}>
            <DismissContext.Provider value={dismiss}>
                {children}
                <Snackbar
                    open={open}
                    anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                    autoHideDuration={null}
                    onMouseEnter={() => (paused.current = true)}
                    onMouseLeave={() => (paused.current = false)}
                    message={
                        <>
                            {current?.message}
                            {/* The bar along the bottom edge shrinks while the Undo is still possible. */}
                            <Box
                                sx={{
                                    position: "absolute",
                                    left: 0,
                                    bottom: 0,
                                    height: 3,
                                    bgcolor: "primary.main",
                                    width: `${Math.max(0, remaining / HIDE_MS) * 100}%`,
                                }}
                            />
                        </>
                    }
                    // Where the selection bar floats too: the Undo closes when a selection starts (useDismissUndo).
                    sx={{
                        "& .MuiSnackbarContent-root": {
                            bgcolor: "background.paper",
                            color: "text.primary",
                            backgroundImage: "none",
                            border: 1,
                            borderColor: "divider",
                            position: "relative",
                            overflow: "hidden",
                        },
                        bottom: { xs: `calc(72px + ${castOffset}px + env(safe-area-inset-bottom))`, md: 24 + castOffset },
                    }}
                    action={
                        <Button
                            color="primary"
                            size="small"
                            onClick={() => {
                                setOpen(false);
                                void Promise.resolve(current?.undo()).catch(() => undefined);
                            }}
                        >
                            Undo
                            <Box
                                component="span"
                                sx={{ ml: 0.75, opacity: 0.6, fontSize: "0.75em", display: { xs: "none", md: "inline" } }}
                            >
                                Ctrl+Z
                            </Box>
                        </Button>
                    }
                />
            </DismissContext.Provider>
        </UndoContext.Provider>
    );
};
