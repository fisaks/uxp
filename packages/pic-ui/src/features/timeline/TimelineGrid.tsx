import MovieCreationOutlinedIcon from "@mui/icons-material/MovieCreationOutlined";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import { Alert, Box, Button, CircularProgress, IconButton, Typography } from "@mui/material";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Virtuoso, VirtuosoHandle } from "react-virtuoso";
import { useAppDispatch } from "../../hooks";
import { FLASHBACK_LABEL, useAddToFlashback } from "../flashback/useAddToFlashback";
import { timelineApi, useGetPhotoInfoQuery, useGetTimelineDayQuery, useGetTimelineDaysQuery } from "./timeline.api";
import { PhotoViewer, ViewerPosition } from "../viewer/PhotoViewer";
import { Slideshow } from "../slideshow/Slideshow";
import { useTimelineSlideshow } from "../slideshow/useTimelineSlideshow";
import { PhotoTile } from "../selection/PhotoTile";
import { HighlightChip } from "../highlight/HighlightChip";
import { HighlightDialog } from "../highlight/HighlightDialog";
import { HighlightSubscriptions } from "../highlight/HighlightSubscriptions";
import { useHighlightLookup } from "../highlight/useHighlightLookup";
import { selectHighlightActive } from "../highlight/highlightSelectors";
import { useAppSelector } from "../../hooks";
import { PageHeader } from "../../common/PageHeader";
import { SelectionActionBar } from "../selection/SelectionActionBar";
import { Selection, useSelection } from "../selection/useSelection";
import { useCompactList } from "./useCompactList";
import { MonthPicker } from "./MonthPicker";
import { SCRUB_GUTTER, ScrubBar, ScrubBarHandle, STICKY_TOP } from "./ScrubBar";
import { buildRows, GROUP_GAP, monthStartIndexes, rowIndexForDate, rowIndexForPhoto, TimelineRow } from "./timelineRows";

const GAP = 2;
const MIN_TILE = 120;
const HEADER_HEIGHT = 40;
const PACK_LABEL_HEIGHT = 24;
/** The day at the top of the screen, kept for this tab so a reload (or coming back to the page) lands there instead of at the newest photo. */
const POSITION_KEY = "pic.timelineDay";

const dayTitle = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long", year: "numeric" });

const TileRow = ({
    row,
    tile,
    onOpen,
    selection,
    dayOf,
    highlights,
    flashId,
}: {
    row: Extract<TimelineRow, { kind: "tiles" }>;
    tile: number;
    /** Filled with photo id -> day for every tile that shows, so a range can find the days between two photos. */
    dayOf: Map<number, string>;
    highlights: ReadonlyMap<number, string[]>;
    /** The photo to flash (from "Show in timeline"). */
    flashId?: number;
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
                    highlight={photos?.[i] && highlights.get(photos[i].id)}
                    flash={!!flashId && photos?.[i]?.id === flashId}
                    onOpen={() => onOpen({ date: row.date, index: row.from + i })}
                />
            ))}
        </Box>
    );
};

/** Day title; while selecting, a button takes the whole day in or out of the selection. */
const DayHeader = ({ date, count, selection, onPlay }: { date: string; count: number; selection: Selection; onPlay: () => void }) => {
    const addToFlashback = useAddToFlashback();
    const dispatch = useAppDispatch();
    const { data } = useGetTimelineDayQuery(date, { skip: !selection.active });
    const allSelected = !!data?.length && data.every((p) => selection.ids.has(p.id));
    return (
        <Box sx={{ height: HEADER_HEIGHT, display: "flex", alignItems: "flex-end", gap: 1, pb: 0.5 }}>
            <Typography variant="subtitle2">
                {dayTitle(date)} · {count}
            </Typography>
            {/* Small on purpose: it sits in the line of the label and must not make the row taller. */}
            <IconButton
                aria-label="Play this day as a slideshow"
                title="Play this day as a slideshow"
                onClick={onPlay}
                sx={{ p: 0, width: 20, height: 20, alignSelf: "flex-end", mb: "1px", color: "text.secondary" }}
            >
                <PlayArrowIcon sx={{ fontSize: 16 }} />
            </IconButton>
            <IconButton
                aria-label={`Add this day to ${FLASHBACK_LABEL}`}
                title={`Add this day to ${FLASHBACK_LABEL}`}
                onClick={() =>
                    void addToFlashback(async () => {
                        const request = dispatch(timelineApi.endpoints.getTimelineDay.initiate(date));
                        return request.unwrap().then((photos) => photos.map((p) => p.id)).finally(() => request.unsubscribe());
                    })
                }
                sx={{ p: 0, width: 20, height: 20, alignSelf: "flex-end", mb: "1px", color: "text.secondary" }}
            >
                <MovieCreationOutlinedIcon sx={{ fontSize: 16 }} />
            </IconButton>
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

/** Small date over a short day's tiles on a packed row; while selecting, a tap on it takes the whole day in or out. */
const PackLabel = ({ date, width, selection }: { date: string; width: number; selection: Selection }) => {
    const { data } = useGetTimelineDayQuery(date, { skip: !selection.active });
    const allSelected = !!data?.length && data.every((p) => selection.ids.has(p.id));
    const text = new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
    return (
        <Typography
            variant="caption"
            noWrap
            color={selection.active ? "primary" : "text.primary"}
            title={dayTitle(date)}
            onClick={() =>
                selection.active &&
                data &&
                selection.setMany(
                    data.map((p) => p.id),
                    !allSelected
                )
            }
            sx={{
                display: "block",
                width,
                height: PACK_LABEL_HEIGHT,
                lineHeight: `${PACK_LABEL_HEIGHT}px`,
                fontWeight: 500,
                cursor: selection.active ? "pointer" : "default",
            }}
        >
            {selection.active && (allSelected ? "✓ " : "○ ")}
            {text}
        </Typography>
    );
};

export const TimelineGrid = () => {
    const { data: days, isLoading, isError } = useGetTimelineDaysQuery();
    const containerRef = useRef<HTMLDivElement>(null);
    const virtuosoRef = useRef<VirtuosoHandle>(null);
    const scrubRef = useRef<ScrubBarHandle>(null);
    const [width, setWidth] = useState(0);
    const [visibleMonth, setVisibleMonth] = useState<string>("");
    const [viewing, setViewing] = useState<ViewerPosition | null>(null);
    const closeViewer = useCallback(() => setViewing(null), []);
    // The URL names the open photo (`?photo=`): coming back to the page (Back, reload, a link) opens it again, so find its day and place.
    const [params, setParams] = useSearchParams();
    const photoParam = Number(params.get("photo")) || undefined;
    const restoring = viewing === null && photoParam !== undefined;
    const { data: restoreInfo } = useGetPhotoInfoQuery(photoParam ?? 0, { skip: !restoring });
    const { data: restoreDay } = useGetTimelineDayQuery(restoreInfo?.day ?? "", { skip: !restoring || !restoreInfo });
    useEffect(() => {
        if (!restoring || !restoreInfo || !restoreDay) return;
        const index = restoreDay.findIndex((p) => p.id === photoParam);
        if (index >= 0) setViewing({ date: restoreInfo.day, index });
    }, [restoring, restoreInfo, restoreDay, photoParam]);
    // "Show in timeline" (`?locate=<id>`): scroll to the photo, flash it, and take the parameter out of the URL again.
    const locateId = Number(params.get("locate")) || undefined;
    const { data: locateInfo } = useGetPhotoInfoQuery(locateId ?? 0, { skip: !locateId });
    const { data: locateDay } = useGetTimelineDayQuery(locateInfo?.day ?? "", { skip: !locateInfo });
    const [flashId, setFlashId] = useState<number>();
    const dispatch = useAppDispatch();
    const highlights = useHighlightLookup();
    const highlightActive = useAppSelector(selectHighlightActive);
    const [highlightOpen, setHighlightOpen] = useState(false);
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

    // The selected photos, oldest first, as a slideshow: their days are read (the tiles that were shown know their day).
    const slideshow = useTimelineSlideshow();
    const playSelection = async () => {
        // Photos picked with "Select day" or a range may not have had their tiles shown: those are asked for their day.
        const dates = new Set<string>();
        await Promise.all(
            Array.from(selection.ids).map(async (id) => {
                let date = dayOf.current.get(id);
                if (!date) {
                    const request = dispatch(timelineApi.endpoints.getPhotoInfo.initiate(id));
                    date = await request.unwrap().then((info) => info.day).catch(() => undefined).finally(() => request.unsubscribe());
                }
                if (date) dates.add(date);
            })
        );
        // Oldest day first, as the story happened (the grid has the newest on top).
        const ordered = (days ?? []).map((d) => d.date).filter((d) => dates.has(d)).reverse();
        const lists = await slideshow.fetchDays(ordered);
        const photos = lists.flat().filter((p) => selection.ids.has(p.id));
        if (photos.length) slideshow.startWithPhotos(photos);
    };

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
    const [compact, setCompact] = useCompactList();
    // Compact leaves room for one group gap, so a row of `columns` tiles can still be split into two day groups (on a phone: 1 + 2 photos).
    const reserved = compact ? GROUP_GAP : 0;
    const tile = width > 0 ? Math.floor((width - GAP * (columns - 1) - reserved) / columns) : MIN_TILE;
    const rows = useMemo(() => buildRows(days ?? [], columns, tile, GAP, width, compact), [days, columns, tile, width, compact]);
    const monthStarts = useMemo(() => monthStartIndexes(rows), [rows]);

    const months = useMemo(() => Array.from(monthStarts.keys()), [monthStarts]); // newest first
    const currentMonth = visibleMonth || months[0] || "";

    // First row of each year (the newest month of a year comes first), for the scrub bar's ticks.
    const yearStarts = useMemo(() => {
        const result: { year: string; row: number }[] = [];
        monthStarts.forEach((row, month) => {
            if (result[result.length - 1]?.year !== month.slice(0, 4)) result.push({ year: month.slice(0, 4), row });
        });
        return result;
    }, [monthStarts]);
    const rowLabel = (row: number) => {
        const date = rows[row]?.date;
        return date ? new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "";
    };

    // The page header sticks under the app bar, so a row scrolled to "start" would hide behind it: stop that far above.
    const stickyOffset = () => -(window.matchMedia("(min-width:600px)").matches ? STICKY_TOP.sm : STICKY_TOP.xs);
    const scrollToRow = (index: number) => virtuosoRef.current?.scrollToIndex({ index, align: "start", offset: stickyOffset() });
    // Read once: where the grid starts when it first shows.
    const savedDay = useRef(sessionStorage.getItem(POSITION_KEY));
    const startRow = useMemo(() => (savedDay.current ? rowIndexForDate(rows, savedDay.current) : 0), [rows]);

    const jump = (month: string) => {
        const index = monthStarts.get(month);
        if (index !== undefined) scrollToRow(index);
    };

    const locateRow = locateId && locateInfo && locateDay ? rowIndexForPhoto(rows, locateInfo.day, locateDay.findIndex((p) => p.id === locateId)) : -1;
    const locateDone = useRef<number>();
    useEffect(() => {
        if (!locateId || locateRow < 0 || width === 0 || locateDone.current === locateId) return;
        locateDone.current = locateId;
        // The list has only just been laid out (the page was opened for this), and rows still being measured move the target: scroll after it
        // has settled, and once more after the first scroll has loaded the tiles around the photo.
        const scroll = () => virtuosoRef.current?.scrollToIndex({ index: locateRow, align: "center" });
        window.setTimeout(scroll, 150);
        window.setTimeout(() => {
            scroll();
            setFlashId(locateId);
        }, 600);
        setParams(
            (p) => {
                p.delete("locate");
                return p;
            },
            { replace: true }
        );
        // No cleanup: removing the parameter changes `locateId`, which would cancel these timers at once.
        window.setTimeout(() => setFlashId(undefined), 4500);
    }, [locateId, locateRow, width, setParams]);

    if (isLoading) return <CircularProgress sx={{ m: 2 }} />;
    if (isError) return <Alert severity="error">The photos could not be loaded</Alert>;
    if (!days?.length) return <Alert severity="info">There are no photos yet. Start a scan of the library first.</Alert>;

    return (
        <Box>
            <PageHeader
                title="Photos"
                selection={{ active: selection.active, onStart: selection.start }}
                menu={[
                    { label: highlightActive ? "Highlight… (on)" : "Highlight…", onClick: () => setHighlightOpen(true) },
                    { label: "Compact list", checked: compact, onClick: () => setCompact(!compact) },
                ]}
                extra={
                    <>
                        <HighlightChip onOpen={() => setHighlightOpen(true)} />
                        <MonthPicker months={months} current={currentMonth} onPick={jump} />
                    </>
                }
            />
            <Box ref={containerRef} sx={{ mr: `${SCRUB_GUTTER}px` }}>
                {width > 0 && (
                    <Virtuoso
                        ref={virtuosoRef}
                        useWindowScroll
                        initialTopMostItemIndex={{ index: startRow, align: "start", offset: stickyOffset() }}
                        data={rows}
                        overscan={600}
                        rangeChanged={({ startIndex }) => {
                            const row = rows[startIndex];
                            if (row) {
                                setVisibleMonth(row.date.slice(0, 7));
                                sessionStorage.setItem(POSITION_KEY, row.date);
                            }
                            scrubRef.current?.setRow(startIndex);
                        }}
                        itemContent={(_, row) =>
                            row.kind === "header" ? (
                                <DayHeader date={row.date} count={row.count} selection={selection} onPlay={() => void slideshow.startFromDay(row.date, 0)} />
                            ) : row.kind === "pack" ? (
                                <Box sx={{ display: "flex", gap: `${GROUP_GAP}px`, pt: 0.5 }}>
                                    {row.groups.map((g) => (
                                        <Box key={g.date}>
                                            <PackLabel date={g.date} width={g.count * tile + (g.count - 1) * GAP} selection={selection} />
                                            <TileRow
                                                row={{ kind: "tiles", date: g.date, from: 0, to: g.count }}
                                                tile={tile}
                                                onOpen={setViewing}
                                                selection={selection}
                                                dayOf={dayOf.current}
                                                highlights={highlights}
                                                flashId={flashId}
                                            />
                                        </Box>
                                    ))}
                                </Box>
                            ) : (
                                <TileRow row={row} tile={tile} onOpen={setViewing} selection={selection} dayOf={dayOf.current} highlights={highlights} flashId={flashId} />
                            )
                        }
                    />
                )}
            </Box>
            <ScrubBar
                ref={scrubRef}
                rowCount={rows.length}
                yearStarts={yearStarts}
                labelFor={rowLabel}
                raised={selection.active}
                onJump={scrollToRow}
            />
            {selection.active && <SelectionActionBar
                    photoIds={Array.from(selection.ids)}
                    onDone={selection.clear}
                    extras={{ more: [{ label: "Slideshow", disabled: !selection.ids.size, onClick: () => void playSelection() }] }}
                />}
            <HighlightSubscriptions />
            {highlightOpen && <HighlightDialog onClose={() => setHighlightOpen(false)} />}
            {slideshow.playing && (
                <Slideshow photos={slideshow.playing.photos} startIndex={slideshow.playing.startIndex} onClose={slideshow.close} />
            )}
            {viewing && <PhotoViewer position={viewing} days={days} onChange={setViewing} onClose={closeViewer} />}
        </Box>
    );
};
