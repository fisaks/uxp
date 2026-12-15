import { TimelineDay } from "@pic/common";

/** A line of the grid: a day heading, or a row of tiles `from` (included) to `to` (excluded) of that day. */
export type TimelineRow = { kind: "header"; date: string; count: number } | { kind: "tiles"; date: string; from: number; to: number };

/** Lays the days out as rows for a given number of tiles per row. Needs only the counts, so the whole grid can be virtualized. */
export function buildRows(days: TimelineDay[], columns: number): TimelineRow[] {
    const rows: TimelineRow[] = [];
    for (const day of days) {
        rows.push({ kind: "header", date: day.date, count: day.count });
        for (let from = 0; from < day.count; from += columns) {
            rows.push({ kind: "tiles", date: day.date, from, to: Math.min(from + columns, day.count) });
        }
    }
    return rows;
}

/** Index of the first row of each month (`YYYY-MM`), for jumping. */
export function monthStartIndexes(rows: TimelineRow[]): Map<string, number> {
    const result = new Map<string, number>();
    rows.forEach((row, index) => {
        if (row.kind === "header" && !result.has(row.date.slice(0, 7))) result.set(row.date.slice(0, 7), index);
    });
    return result;
}
