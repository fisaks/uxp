import { Alert, Box, Button, CircularProgress, MenuItem, Select, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Virtuoso, VirtuosoHandle } from "react-virtuoso";
import { apiUrl } from "../../api/pic-urls";
import { useGetTimelineDayQuery, useGetTimelineDaysQuery } from "./timeline.api";
import { PhotoViewer, ViewerPosition } from "../viewer/PhotoViewer";
import { SelectionBar } from "./SelectionBar";
import { buildRows, monthStartIndexes, TimelineRow } from "./timelineRows";

const GAP = 2;
const MIN_TILE = 120;
const HEADER_HEIGHT = 40;

const dayTitle = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" });

type Selection = { active: boolean; ids: Set<number>; toggle: (id: number) => void };

const TileRow = ({ row, tile, onOpen, selection }: { row: Extract<TimelineRow, { kind: "tiles" }>; tile: number; onOpen: (position: ViewerPosition) => void; selection: Selection }) => {
    const { data } = useGetTimelineDayQuery(row.date);
    const photos = data?.slice(row.from, row.to);
    return (
        <Box sx={{ display: "flex", gap: `${GAP}px`, height: tile, mb: `${GAP}px` }}>
            {Array.from({ length: row.to - row.from }, (_, i) => {
                const photo = photos?.[i];
                return (
                    <Box key={i} sx={{ position: "relative", width: tile, height: tile, bgcolor: "action.hover", flexShrink: 0, cursor: photo ? "pointer" : "default" }} onClick={() => photo && (selection.active ? selection.toggle(photo.id) : onOpen({ date: row.date, index: row.from + i }))}>
                        {photo && (
                            <img
                                src={apiUrl(`photos/${photo.id}/image/thumb?v=${photo.sha256}`)}
                                alt=""
                                loading="lazy"
                                style={{ width: tile, height: tile, objectFit: "cover", display: "block" }}
                            />
                        )}
                        {photo && selection.active && (
                            <Box
                                sx={{
                                    position: "absolute",
                                    inset: 0,
                                    border: selection.ids.has(photo.id) ? "4px solid" : "none",
                                    borderColor: "primary.main",
                                    bgcolor: selection.ids.has(photo.id) ? "rgba(25, 118, 210, 0.25)" : "transparent",
                                }}
                            >
                                <Box sx={{ position: "absolute", top: 4, left: 4, width: 20, height: 20, borderRadius: "50%", border: "2px solid white", bgcolor: selection.ids.has(photo.id) ? "primary.main" : "rgba(0,0,0,0.3)", color: "white", fontSize: 13, lineHeight: "16px", textAlign: "center" }}>
                                    {selection.ids.has(photo.id) ? "✓" : ""}
                                </Box>
                            </Box>
                        )}
                    </Box>
                );
            })}
        </Box>
    );
};

/** Day title; while selecting, a button takes the whole day in or out of the selection. */
const DayHeader = ({ date, count, selection }: { date: string; count: number; selection: Selection }) => {
    const { data } = useGetTimelineDayQuery(date, { skip: !selection.active });
    const allSelected = !!data?.length && data.every((p) => selection.ids.has(p.id));
    return (
        <Box sx={{ height: HEADER_HEIGHT, display: "flex", alignItems: "flex-end", gap: 1, pb: 0.5 }}>
            <Typography variant="subtitle2">
                {dayTitle(date)} · {count}
            </Typography>
            {selection.active && data && (
                <Button size="small" sx={{ py: 0, minWidth: 0 }} onClick={() => data.filter((p) => selection.ids.has(p.id) === allSelected).forEach((p) => selection.toggle(p.id))}>
                    {allSelected ? "Clear day" : "Select day"}
                </Button>
            )}
        </Box>
    );
};

export const TimelineGrid = () => {
    const { data: days, isLoading, isError } = useGetTimelineDaysQuery();
    const portalContainer = usePortalContainerRef();
    const containerRef = useRef<HTMLDivElement>(null);
    const virtuosoRef = useRef<VirtuosoHandle>(null);
    const [width, setWidth] = useState(0);
    const [visibleMonth, setVisibleMonth] = useState<string>("");
    const [viewing, setViewing] = useState<ViewerPosition | null>(null);
    const [selecting, setSelecting] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
    const selection: Selection = useMemo(
        () => ({
            active: selecting,
            ids: selectedIds,
            toggle: (id) =>
                setSelectedIds((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(id)) next.add(id);
                    return next;
                }),
        }),
        [selecting, selectedIds],
    );
    const stopSelecting = () => {
        setSelecting(false);
        setSelectedIds(new Set());
    };

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const observer = new ResizeObserver(() => setWidth(el.clientWidth));
        observer.observe(el);
        setWidth(el.clientWidth);
        return () => observer.disconnect();
    }, [days]);

    const columns = Math.max(3, Math.floor((width + GAP) / (MIN_TILE + GAP)));
    const tile = width > 0 ? Math.floor((width - GAP * (columns - 1)) / columns) : MIN_TILE;
    const rows = useMemo(() => buildRows(days ?? [], columns), [days, columns]);
    const monthStarts = useMemo(() => monthStartIndexes(rows), [rows]);

    const months = useMemo(() => Array.from(monthStarts.keys()), [monthStarts]); // newest first
    const years = useMemo(() => Array.from(new Set(months.map((m) => m.slice(0, 4)))), [months]);
    const currentMonth = visibleMonth || months[0] || "";
    const currentYear = currentMonth.slice(0, 4);
    const monthsOfYear = months.filter((m) => m.startsWith(currentYear));

    const jump = (month: string) => {
        const index = monthStarts.get(month);
        if (index !== undefined) virtuosoRef.current?.scrollToIndex({ index, align: "start" });
    };

    if (isLoading) return <CircularProgress sx={{ m: 2 }} />;
    if (isError) return <Alert severity="error">The photos could not be loaded</Alert>;
    if (!days?.length) return <Alert severity="info">There are no photos yet. Start a scan of the library first.</Alert>;

    return (
        <Box ref={containerRef}>
            <Box sx={{ position: "sticky", top: 0, zIndex: 2, bgcolor: "background.paper", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, py: 0.5 }}>
                <Select size="small" MenuProps={{ container: portalContainer.current }} value={currentYear} onChange={(e) => jump(months.find((m) => m.startsWith(e.target.value)) ?? "")}>
                    {years.map((y) => (
                        <MenuItem key={y} value={y}>
                            {y}
                        </MenuItem>
                    ))}
                </Select>
                <Select size="small" MenuProps={{ container: portalContainer.current }} value={currentMonth} onChange={(e) => jump(e.target.value)}>
                    {monthsOfYear.map((m) => (
                        <MenuItem key={m} value={m}>
                            {new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: "long" })}
                        </MenuItem>
                    ))}
                </Select>
                {selecting ? (
                    <>
                        <SelectionBar photoIds={Array.from(selectedIds)} onDone={stopSelecting} />
                        <Button onClick={stopSelecting}>Cancel</Button>
                    </>
                ) : (
                    <Button onClick={() => setSelecting(true)}>Select</Button>
                )}
            </Box>
            {width > 0 && (
                <Virtuoso
                    ref={virtuosoRef}
                    useWindowScroll
                    data={rows}
                    overscan={600}
                    rangeChanged={({ startIndex }) => {
                        const row = rows[startIndex];
                        if (row) setVisibleMonth(row.date.slice(0, 7));
                    }}
                    itemContent={(_, row) =>
                        row.kind === "header" ? (
                            <DayHeader date={row.date} count={row.count} selection={selection} />
                        ) : (
                            <TileRow row={row} tile={tile} onOpen={setViewing} selection={selection} />
                        )
                    }
                />
            )}
            {viewing && <PhotoViewer position={viewing} days={days} onChange={setViewing} onClose={() => setViewing(null)} />}
        </Box>
    );
};
