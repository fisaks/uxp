import { createSlice, PayloadAction } from "@reduxjs/toolkit";

export type HighlightKind = "tag" | "album" | "flashback";
export type HighlightItem = { kind: HighlightKind; id: number; color: string };
type HighlightRef = Pick<HighlightItem, "kind" | "id">;

/** Eight colors that are easy to tell apart on photos; a new highlight takes the first one not in use. */
export const HIGHLIGHT_PALETTE = ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#00acc1", "#1e88e5", "#8e24aa", "#d81b60"];

/** Where the highlights are kept in this browser, so they survive a reload. */
export const HIGHLIGHT_STORAGE_KEY = "pic.highlight";

const isItem = (v: unknown): v is HighlightItem => {
    const item = v as HighlightItem;
    return (
        !!item &&
        (item.kind === "tag" || item.kind === "album" || item.kind === "flashback") &&
        Number.isInteger(item.id) &&
        typeof item.color === "string" &&
        item.color.length > 0
    );
};

const load = (): HighlightItem[] => {
    try {
        const stored = JSON.parse(localStorage.getItem(HIGHLIGHT_STORAGE_KEY) ?? "[]");
        return Array.isArray(stored) ? stored.filter(isItem) : [];
    } catch {
        return [];
    }
};

const same = (a: HighlightRef, b: HighlightRef) => a.kind === b.kind && a.id === b.id;

const highlightSlice = createSlice({
    name: "highlight",
    initialState: { items: load() },
    reducers: {
        highlightAdded: (slice, action: PayloadAction<HighlightRef>) => {
            if (slice.items.some((i) => same(i, action.payload))) return;
            const color = HIGHLIGHT_PALETTE.find((c) => !slice.items.some((i) => i.color === c)) ?? HIGHLIGHT_PALETTE[slice.items.length % HIGHLIGHT_PALETTE.length];
            slice.items.push({ ...action.payload, color });
        },
        highlightRemoved: (slice, action: PayloadAction<HighlightRef>) => {
            slice.items = slice.items.filter((i) => !same(i, action.payload));
        },
        highlightColorSet: (slice, action: PayloadAction<HighlightRef & { color: string }>) => {
            const item = slice.items.find((i) => same(i, action.payload));
            if (item) item.color = action.payload.color;
        },
        highlightCleared: (slice) => {
            slice.items = [];
        },
    },
});

export const { highlightAdded, highlightRemoved, highlightColorSet, highlightCleared } = highlightSlice.actions;
export const highlightReducer = highlightSlice.reducer;
