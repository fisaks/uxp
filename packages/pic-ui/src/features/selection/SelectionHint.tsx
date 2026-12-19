import { Paper, Typography, useMediaQuery } from "@mui/material";
import React, { useEffect, useState } from "react";
import { useCastOffset } from "../cast/useCastOffset";

const SHOW_MS = 4000;

/** A short note just above the action bar that fades after a few seconds (and once a second photo is picked): tells how to select a range. Does not move the page. */
export const SelectionHint = ({ count }: { count: number }) => {
    const touch = useMediaQuery("(hover: none)");
    const castOffset = useCastOffset();
    const [expired, setExpired] = useState(false);
    useEffect(() => {
        const timer = window.setTimeout(() => setExpired(true), SHOW_MS);
        return () => window.clearTimeout(timer);
    }, []);
    if (expired || count > 1) return null;
    return (
        <Paper
            elevation={2}
            sx={{
                position: "fixed",
                zIndex: 1200,
                left: "50%",
                transform: "translateX(-50%)",
                bottom: { xs: `calc(72px + 72px + ${castOffset}px + env(safe-area-inset-bottom))`, md: `calc(16px + 60px + ${castOffset}px + env(safe-area-inset-bottom))` },
                px: 1,
                py: 0.25,
                borderRadius: 4,
                whiteSpace: "nowrap",
                pointerEvents: "none",
                backgroundImage: "none",
            }}
        >
            <Typography variant="caption" color="text.secondary">
                {touch ? "Long-press: select up to here" : "Shift-click: select up to here"}
            </Typography>
        </Paper>
    );
};
