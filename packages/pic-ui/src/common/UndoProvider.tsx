import { Box, Button, Snackbar } from "@mui/material";
import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

const HIDE_MS = 6000;
const TICK_MS = 50;

type Undo = { message: string; undo: () => Promise<unknown> | void };

const UndoContext = createContext<(message: string, undo: Undo["undo"]) => void>(() => undefined);

/** `showUndo("Removed 5", undoFn)` after an action ran: shows the message with an Undo button for a few seconds; Undo calls `undoFn` (the opposite request). A new one replaces the old. */
export const useUndo = () => useContext(UndoContext);

/** Mounted once for the app, so the snackbar survives leaving the page that did the action. */
export const UndoProvider = ({ children }: { children: ReactNode }) => {
    const [current, setCurrent] = useState<Undo | null>(null);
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

    return (
        <UndoContext.Provider value={value}>
            {children}
            <Snackbar
                open={open}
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
                // Above the phone tab bar (the selection bar has closed by now).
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
                    bottom: { xs: "calc(72px + env(safe-area-inset-bottom))", md: 24 },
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
                    </Button>
                }
            />
        </UndoContext.Provider>
    );
};
