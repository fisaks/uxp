import { Box, Typography } from "@mui/material";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useCastOffset } from "../cast/useCastOffset";

export const SCRUB_GUTTER = 32;
/** Bottom edge of the UXP app bar plus the sticky page header (px, phone / from `sm`); a jump target must land below it. */
export const STICKY_TOP = { xs: 112, sm: 120 };
const THUMB = 28;
const MIN_LABEL_GAP = 18;

export type ScrubBarHandle = {
    /** The row now at the top of the grid; moves the thumb without re-rendering the grid. */
    setRow: (row: number) => void;
};

type Props = {
    rowCount: number;
    /** First row of each year, newest year first. */
    yearStarts: { year: string; row: number }[];
    /** Text shown beside the thumb while dragging, for a row. */
    labelFor: (row: number) => string;
    onJump: (row: number) => void;
    /** Lifts the bar's bottom end above the selection action bar. */
    raised: boolean;
};

/** Thin bar along the right edge: the thumb shows the place in the whole library, a year tick marks where each year starts; drag or tap to jump. */
export const ScrubBar = forwardRef<ScrubBarHandle, Props>(({ rowCount, yearStarts, labelFor, onJump, raised }, ref) => {
    const trackRef = useRef<HTMLDivElement>(null);
    const castOffset = useCastOffset();
    const [height, setHeight] = useState(0);
    const [row, setRow] = useState(0);
    const [dragRow, setDragRow] = useState<number | null>(null);
    const lastRow = useRef(-1);
    useImperativeHandle(ref, () => ({ setRow }), []);

    useEffect(() => {
        const el = trackRef.current;
        if (!el) return;
        const observer = new ResizeObserver(() => setHeight(el.clientHeight));
        observer.observe(el);
        setHeight(el.clientHeight);
        return () => observer.disconnect();
    }, []);

    const span = Math.max(1, rowCount - 1);
    const usable = Math.max(1, height - THUMB);
    const yOf = (r: number) => THUMB / 2 + (r / span) * usable;

    const labelled = new Set<string>();
    let lastY = -Infinity;
    for (const { year, row: r } of yearStarts) {
        const y = yOf(r);
        if (y - lastY >= MIN_LABEL_GAP) {
            labelled.add(year);
            lastY = y;
        }
    }

    const rowAt = (clientY: number) => {
        const rect = trackRef.current!.getBoundingClientRect();
        const f = Math.min(1, Math.max(0, (clientY - rect.top - THUMB / 2) / usable));
        return Math.round(f * span);
    };
    const move = (clientY: number) => {
        const r = rowAt(clientY);
        setDragRow(r);
        if (r !== lastRow.current) {
            lastRow.current = r;
            onJump(r);
        }
    };

    const shown = dragRow ?? row;
    return (
        <Box
            ref={trackRef}
            sx={{
                position: "fixed",
                right: 0,
                width: SCRUB_GUTTER,
                top: STICKY_TOP,
                bottom: raised ? { xs: 150 + castOffset, sm: 90 + castOffset } : { xs: `calc(64px + ${castOffset}px + env(safe-area-inset-bottom))`, sm: 8 + castOffset },
                zIndex: 1,
                touchAction: "none",
                userSelect: "none",
                cursor: "pointer",
            }}
            onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                lastRow.current = -1;
                move(e.clientY);
            }}
            onPointerMove={(e) => dragRow !== null && move(e.clientY)}
            onPointerUp={() => setDragRow(null)}
            onPointerCancel={() => setDragRow(null)}
        >
            <Box sx={{ position: "absolute", right: 8, top: 0, bottom: 0, width: 2, bgcolor: "divider" }} />
            {yearStarts.map(({ year, row: r }) => (
                <Box key={year} sx={{ position: "absolute", right: 0, top: yOf(r), width: "100%", pointerEvents: "none" }}>
                    <Box sx={{ position: "absolute", right: 6, width: 6, height: 2, bgcolor: "text.secondary" }} />
                    {labelled.has(year) && (
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ position: "absolute", right: 14, top: -8, fontSize: 10, lineHeight: "16px" }}
                        >
                            {year}
                        </Typography>
                    )}
                </Box>
            ))}
            <Box
                sx={{
                    position: "absolute",
                    right: 5,
                    width: 8,
                    height: THUMB,
                    top: yOf(shown) - THUMB / 2,
                    borderRadius: 1,
                    bgcolor: "primary.main",
                    pointerEvents: "none",
                }}
            />
            {dragRow !== null && (
                <Typography
                    variant="body2"
                    sx={{
                        position: "absolute",
                        right: SCRUB_GUTTER + 4,
                        top: yOf(dragRow) - 16,
                        px: 1.5,
                        py: 0.5,
                        borderRadius: 1,
                        bgcolor: "background.paper",
                        border: 1,
                        borderColor: "divider",
                        whiteSpace: "nowrap",
                        pointerEvents: "none",
                    }}
                >
                    {labelFor(dragRow)}
                </Typography>
            )}
        </Box>
    );
});
