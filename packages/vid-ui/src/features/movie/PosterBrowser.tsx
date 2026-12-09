import { Box, ButtonBase, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import MovieIcon from "@mui/icons-material/Movie";
import { MovieItem } from "@vid/common";
import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { MovieTile } from "./MovieTile";
import { posterUrl } from "./movieUrls";
import { DEFAULT_SORT, Sort, sortEntries } from "./sortEntries";
import { SortPicker } from "./SortPicker";

/** One tile of the list: a film, or a series with the episode that carries what TMDB says of it. */
export type BrowseEntry = {
    key: string;
    name: string;
    item: MovieItem;
    /** When the film, or the newest episode of the series, was added. */
    addedAt: number;
    to: string;
    caption?: string;
    /** Whether the poster has the NEW chip. */
    isNew?: boolean;
};

type View = "all" | "genres";

type BrowseState = { sort: Sort; view: View };

const INITIAL: BrowseState = { sort: DEFAULT_SORT, view: "all" };

const GRID_SX = { display: "grid", gap: 2, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" };

/** The sort and the view of a list live for the session. The genre that is open is in the address, so Back leaves it like any page. */
const usePersistedState = (storageKey: string): [BrowseState, (patch: Partial<BrowseState>) => void] => {
    const [state, setState] = useState<BrowseState>(() => {
        try {
            return { ...INITIAL, ...(JSON.parse(sessionStorage.getItem(storageKey) ?? "null") as Partial<BrowseState> | null) };
        } catch {
            return INITIAL;
        }
    });
    const update = (patch: Partial<BrowseState>) => {
        const next = { ...state, ...patch };
        setState(next);
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
            // Storage is not available, so the list is not remembered.
        }
    };
    return [state, update];
};

/** TMDB names some series genres as two, such as `Action & Adventure`, which belong in both lists. Its `Sci-Fi` is `Science Fiction` for films. */
const splitGenre = (genre: string) => genre.split(" & ").map((g) => (g === "Sci-Fi" ? "Science Fiction" : g));

const genresOf = ({ item }: BrowseEntry) => [...new Set((item.details?.genres ?? []).flatMap(splitGenre))];

/** The tile of a genre: a dimmed mosaic of the posters of its best rated entries, with the name and the count over it. */
const GenreTile: React.FC<{ genre: string; entries: BrowseEntry[]; onOpen: () => void }> = ({ genre, entries, onOpen }) => {
    const withPoster = sortEntries(entries, { field: "rating", direction: "desc" }).filter((e) => e.item.hasPoster);
    // A mosaic of fewer than four posters has empty cells, so a genre with so few shows its best poster alone.
    const posters = withPoster.length >= 4 ? withPoster.slice(0, 4) : withPoster.slice(0, 1);
    return (
        <ButtonBase
            onClick={onOpen}
            sx={{
                display: "block",
                width: "100%",
                borderRadius: 1,
                transition: "box-shadow 0.15s",
                "&:hover, &:focus-visible": { boxShadow: (theme) => `0 0 0 2px ${theme.palette.primary.main}` },
            }}
        >
            <Box
                sx={{
                    position: "relative",
                    aspectRatio: "2 / 3",
                    bgcolor: "action.hover",
                    borderRadius: 1,
                    overflow: "hidden",
                    display: "grid",
                    gridTemplateColumns: posters.length > 1 ? "1fr 1fr" : "1fr",
                    gridTemplateRows: posters.length > 1 ? "1fr 1fr" : "1fr",
                }}
            >
                {posters.map((e) => (
                    <Box
                        key={e.key}
                        component="img"
                        src={posterUrl(e.item.id)}
                        alt=""
                        loading="lazy"
                        sx={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
                    />
                ))}
                <Stack
                    alignItems="center"
                    justifyContent="center"
                    sx={{ position: "absolute", inset: 0, bgcolor: "rgba(0, 0, 0, 0.62)", color: "common.white", p: 1, textAlign: "center" }}
                >
                    {posters.length === 0 && <MovieIcon sx={{ fontSize: 32, opacity: 0.5, mb: 1 }} />}
                    <Typography variant="h5" sx={{ fontWeight: 700, lineHeight: 1.2, wordBreak: "break-word", fontSize: "1.75rem" }}>
                        {genre}
                    </Typography>
                    <Typography variant="body1" sx={{ opacity: 0.85 }}>
                        {entries.length}
                    </Typography>
                </Stack>
            </Box>
        </ButtonBase>
    );
};

type PosterBrowserProps = {
    entries: BrowseEntry[];
    /** The words for a count, such as `film` and `films`. */
    noun: { one: string; many: string };
    /** Where the state is kept in the session, one per list. */
    storageKey: string;
};

/** The entries as a grid of posters, with the sort of the list and a view of the genres to browse by. */
export const PosterBrowser: React.FC<PosterBrowserProps> = ({ entries, noun, storageKey }) => {
    const [{ sort, view }, update] = usePersistedState(storageKey);
    const [params, setParams] = useSearchParams();
    const genre = params.get("genre");

    const byGenre = useMemo(() => {
        const map = new Map<string, BrowseEntry[]>();
        entries.forEach((e) => genresOf(e).forEach((g) => map.set(g, [...(map.get(g) ?? []), e])));
        return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    }, [entries]);

    // A genre that no longer has entries, such as after the library changed, is no longer open.
    const openGenre = genre !== null && byGenre.some(([g]) => g === genre) ? genre : null;
    const shown = useMemo(
        () => sortEntries(openGenre ? entries.filter((e) => genresOf(e).includes(openGenre)) : entries, sort),
        [entries, openGenre, sort],
    );
    const plural = (n: number) => `${n} ${n === 1 ? noun.one : noun.many}`;
    const showGenreTiles = view === "genres" && openGenre === null;

    return (
        <>
            <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" sx={{ mb: 2, gap: 1 }}>
                <Stack direction="row" alignItems="center" spacing={1}>
                    <Typography variant="body2" color="text.secondary">
                        {showGenreTiles ? `${byGenre.length} genres` : `${openGenre ? `${openGenre}: ` : ""}${plural(shown.length)}`}
                    </Typography>
                </Stack>
                <Stack direction="row" alignItems="center" spacing={1}>
                    <ToggleButtonGroup size="small" exclusive value={openGenre ? "genres" : view} sx={{ "& .MuiToggleButton-root": { color: "text.secondary" }, "& .Mui-selected": { color: "text.primary" } }} onChange={(_, v: View | null) => {
                            if (!v) return;
                            update({ view: v });
                            setParams({}, { replace: true });
                        }}>
                        <ToggleButton value="all">All</ToggleButton>
                        <ToggleButton value="genres">Genres</ToggleButton>
                    </ToggleButtonGroup>
                    {!showGenreTiles && <SortPicker sort={sort} onChange={(s) => update({ sort: s })} />}
                </Stack>
            </Stack>
            <Box sx={GRID_SX}>
                {showGenreTiles
                    ? byGenre.map(([g, list]) => <GenreTile key={g} genre={g} entries={list} onOpen={() => setParams({ genre: g })} />)
                    : shown.map((e) => <MovieTile key={e.key} item={e.item} to={e.to} title={e.name} caption={e.caption} isNew={e.isNew} />)}
            </Box>
        </>
    );
};
