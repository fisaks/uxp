import { TimelineDay } from "@pic/common";

/** A line of the grid: a day heading, or a row of tiles `from` (included) to `to` (excluded) of that day. */
export type TimelineRow =
    | { kind: "header"; date: string; count: number }
    | { kind: "tiles"; date: string; from: number; to: number }
    /** Several short days side by side, each with a small date label; `date` is the first group's day. */
    | { kind: "pack"; date: string; groups: TimelineDay[] };

/** Space between two day groups on a packed row (a tile gap is smaller, so the groups read as separate). */
export const GROUP_GAP = 14;

/**
 * Lays the days out as rows. A day with fewer photos than a row holds is "short"; consecutive short days share a row
 * while their tiles and gaps fit in `width`. A short day left alone, and every longer day, gets a heading and tile rows.
 * Without `compact` every day gets its own heading. Needs only the counts, so the whole grid can be virtualized.
 */
export function buildRows(days: TimelineDay[], columns: number, tile: number, gap: number, width: number, compact: boolean): TimelineRow[] {
    const rows: TimelineRow[] = [];
    const widthOf = (groups: TimelineDay[]) => {
        const tiles = groups.reduce((sum, g) => sum + g.count, 0);
        return tiles * tile + (tiles - groups.length) * gap + (groups.length - 1) * GROUP_GAP;
    };
    const addDay = (day: TimelineDay) => {
        rows.push({ kind: "header", date: day.date, count: day.count });
        for (let from = 0; from < day.count; from += columns) {
            rows.push({ kind: "tiles", date: day.date, from, to: Math.min(from + columns, day.count) });
        }
    };
    let pack: TimelineDay[] = [];
    const flush = () => {
        if (pack.length === 1) addDay(pack[0]);
        else if (pack.length > 1) rows.push({ kind: "pack", date: pack[0].date, groups: pack });
        pack = [];
    };
    for (const day of days) {
        if (!compact || day.count >= columns) {
            flush();
            addDay(day);
            continue;
        }
        if (pack.length && widthOf([...pack, day]) > width) flush();
        pack.push(day);
    }
    flush();
    return rows;
}

/** Index of the first row of each month (`YYYY-MM`), for jumping. */
export function monthStartIndexes(rows: TimelineRow[]): Map<string, number> {
    const result = new Map<string, number>();
    rows.forEach((row, index) => {
        const dates = row.kind === "header" ? [row.date] : row.kind === "pack" ? row.groups.map((g) => g.date) : [];
        for (const date of dates) if (!result.has(date.slice(0, 7))) result.set(date.slice(0, 7), index);
    });
    return result;
}

/** The oldest day a row shows. */
const lastDate = (row: TimelineRow) => (row.kind === "pack" ? row.groups[row.groups.length - 1].date : row.date);

/** Index of the first row that reaches `date` (`YYYY-MM-DD`) or an older day, for putting the grid back where it was; 0 when there is none. */
export function rowIndexForDate(rows: TimelineRow[], date: string): number {
    const index = rows.findIndex((row) => lastDate(row) <= date);
    return index < 0 ? 0 : index;
}

/** Index of the row that shows photo number `index` (oldest first) of day `date`, for scrolling to it; -1 when no row does. */
export function rowIndexForPhoto(rows: TimelineRow[], date: string, index: number): number {
    return rows.findIndex((row) =>
        row.kind === "tiles" ? row.date === date && index >= row.from && index < row.to : row.kind === "pack" && row.groups.some((g) => g.date === date)
    );
}
