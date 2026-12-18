import { Alert, Box, Button, CircularProgress, MenuItem, Select, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import  { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Virtuoso, VirtuosoHandle } from "react-virtuoso";
import { useAppDispatch } from "../../hooks";
import { timelineApi, useGetPhotoInfoQuery, useGetTimelineDayQuery, useGetTimelineDaysQuery } from "./timeline.api";
import { PhotoViewer, ViewerPosition } from "../viewer/PhotoViewer";
import { PhotoTile } from "../selection/PhotoTile";
import { PageHeader } from "../../common/PageHeader";
import { SelectionActionBar } from "../selection/SelectionActionBar";
import { Selection, useSelection } from "../selection/useSelection";
import { buildRows, monthStartIndexes, TimelineRow } from "./timelineRows";

const GAP = 2;
const MIN_TILE = 120;
const HEADER_HEIGHT = 40;

const dayTitle = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" });

const TileRow = ({
    row,
    tile,
    onOpen,
    selection,
    dayOf,
}: {
    row: Extract<TimelineRow, { kind: "tiles" }>;
    tile: number;
    /** Filled with photo id -> day for every tile that shows, so a range can find the days between two photos. */
    dayOf: Map<number, string>;
    onOpen: (position: ViewerPosition) => void;
    selection: Selection;
}) => {
    const { data } = useGetTimelineDayQuery(row.date);
    const photos = data?.slice(row.from, row.to);
    photos?.forEach((p) => dayOf.set(p.id, row.date));
    return (
        <Box sx={{ display: "flex", gap: `${GAP}px`, height: tile, mb: `${GAP}px` }}>
            {Array.from({ length: row.to - row.from }, (_, i) => (
                <PhotoTile
                    key={i}
                    photo={photos?.[i]}
                    size={tile}
                    selection={selection}
                    onOpen={() => onOpen({ date: row.date, index: row.from + i })}
                />
            ))}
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
                <Button
                    size="small"
                    sx={{ py: 0, minWidth: 0 }}
                    onClick={() =>
                        selection.setMany(
                            data.map((p) => p.id),
                            !allSelected
                        )
                    }
                >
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
    const closeViewer = useCallback(() => setViewing(null), []);
    // The URL names the open photo (`?photo=`): coming back to the page (Back, reload, a link) opens it again, so find its day and place.
    const [params] = useSearchParams();
    const photoParam = Number(params.get("photo")) || undefined;
    const restoring = viewing === null && photoParam !== undefined;
    const { data: restoreInfo } = useGetPhotoInfoQuery(photoParam ?? 0, { skip: !restoring });
    const { data: restoreDay } = useGetTimelineDayQuery(restoreInfo?.day ?? "", { skip: !restoring || !restoreInfo });
    useEffect(() => {
        if (!restoring || !restoreInfo || !restoreDay) return;
        const index = restoreDay.findIndex((p) => p.id === photoParam);
        if (index >= 0) setViewing({ date: restoreInfo.day, index });
    }, [restoring, restoreInfo, restoreDay, photoParam]);
    const dispatch = useAppDispatch();
    const dayOf = useRef(new Map<number, string>());
    // Shift-click: the photos between two clicked photos in grid order (days newest first, photos oldest first inside a day); the days in between are fetched.
    const selection = useSelection(async (from, to) => {
        const dates = (days ?? []).map((d) => d.date);
        const dayFrom = dayOf.current.get(from);
        const dayTo = dayOf.current.get(to);
        if (!dayFrom || !dayTo) return [to];
        const first = dates.indexOf(dayFrom);
        const last = dates.indexOf(dayTo);
        const lists = await Promise.all(
            dates.slice(Math.min(first, last), Math.max(first, last) + 1).map((date) => {
                const request = dispatch(timelineApi.endpoints.getTimelineDay.initiate(date));
                return request.unwrap().finally(() => request.unsubscribe());
            })
        );
        const ids = lists.flat().map((p) => p.id);
        const a = ids.indexOf(from);
        const b = ids.indexOf(to);
        // `ids` is already in grid order, so the range runs from the smaller position to the larger.
        const [x, y] = [Math.min(a, b), Math.max(a, b)];
        return x < 0 || y < 0 ? [to] : ids.slice(x, y + 1);
    });

    useEffect(() => {
        if (!selection.active) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && selection.clear();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [selection]);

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
            <PageHeader
                title="Photos"
                selection={{ active: selection.active, onStart: selection.start }}
                below={
                    <Box sx={{ display: "flex", gap: 1, pb: 0.5 }}>
                        <Select
                            size="small"
                            MenuProps={{ container: portalContainer.current }}
                            value={currentYear}
                            onChange={(e) => jump(months.find((m) => m.startsWith(e.target.value)) ?? "")}
                        >
                            {years.map((y) => (
                                <MenuItem key={y} value={y}>
                                    {y}
                                </MenuItem>
                            ))}
                        </Select>
                        <Select
                            size="small"
                            MenuProps={{ container: portalContainer.current }}
                            value={currentMonth}
                            onChange={(e) => jump(e.target.value)}
                        >
                            {monthsOfYear.map((m) => (
                                <MenuItem key={m} value={m}>
                                    {new Date(`${m}-15T12:00:00`).toLocaleDateString(undefined, { month: "long" })}
                                </MenuItem>
                            ))}
                        </Select>
                    </Box>
                }
            />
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
                            <TileRow row={row} tile={tile} onOpen={setViewing} selection={selection} dayOf={dayOf.current} />
                        )
                    }
                />
            )}
            {selection.active && <SelectionActionBar photoIds={Array.from(selection.ids)} onDone={selection.clear} />}
            {viewing && <PhotoViewer position={viewing} days={days} onChange={setViewing} onClose={closeViewer} />}
        </Box>
    );
};
