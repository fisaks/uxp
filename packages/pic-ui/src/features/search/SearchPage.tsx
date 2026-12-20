import { Alert, Autocomplete, Box, CircularProgress, ListItemText, TextField, Typography } from "@mui/material";
import LabelIcon from "@mui/icons-material/LocalOfferOutlined";
import AlbumIcon from "@mui/icons-material/PhotoAlbumOutlined";
import YearIcon from "@mui/icons-material/CalendarMonthOutlined";
import HistoryIcon from "@mui/icons-material/History";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FLASHBACK_LABEL, useAddToFlashback } from "../flashback/useAddToFlashback";
import { PhotoGrid } from "../selection/PhotoGrid";
import { useGetAlbumsQuery, useGetTagsQuery, useGetTimelineDaysQuery, useSearchPhotosQuery } from "../timeline/timeline.api";

type Suggestion = { text: string; kind: "recent" | "tag" | "album" | "year"; count?: number };

const RECENT_KEY = "pic.recentSearches";
const RECENT_MAX = 5;
const MAX_SUGGESTIONS = 12;
/** The most photos a search returns (MAX_HITS in the shared LibrarySearch): this many means there are more. */
const MAX_RESULTS = 1000;

const readRecent = (): string[] => {
    try {
        const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
        return Array.isArray(list) ? list.filter((s) => typeof s === "string").slice(0, RECENT_MAX) : [];
    } catch {
        return [];
    }
};

const saveRecent = (text: string): string[] => {
    const list = [text, ...readRecent().filter((s) => s.toLowerCase() !== text.toLowerCase())].slice(0, RECENT_MAX);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
    return list;
};

const KindIcon = ({ kind }: { kind: Suggestion["kind"] }) =>
    kind === "tag" ? <LabelIcon fontSize="small" /> : kind === "album" ? <AlbumIcon fontSize="small" /> : kind === "year" ? <YearIcon fontSize="small" /> : <HistoryIcon fontSize="small" />;

/** The photos that match the words in the `q` query, best match first. The field suggests tags, albums, years and recent searches. */
export const SearchPage = () => {
    const [params, setParams] = useSearchParams();
    const q = params.get("q")?.trim() ?? "";
    const [text, setText] = useState(q);
    const portalContainer = usePortalContainerRef();
    const [recent, setRecent] = useState(readRecent);
    const { data, isFetching, isError } = useSearchPhotosQuery(q, { skip: !q });
    const addToFlashback = useAddToFlashback();
    const { data: tags } = useGetTagsQuery();
    const { data: albums } = useGetAlbumsQuery();
    const { data: days } = useGetTimelineDaysQuery();

    const all = useMemo<Suggestion[]>(() => {
        const years = new Map<string, number>();
        for (const d of days ?? []) years.set(d.date.slice(0, 4), (years.get(d.date.slice(0, 4)) ?? 0) + d.count);
        return [
            ...(tags ?? []).map((t): Suggestion => ({ text: t.name, kind: "tag", count: t.count })),
            ...(albums ?? []).map((a): Suggestion => ({ text: a.name, kind: "album", count: a.count })),
            ...[...years].sort((a, b) => b[0].localeCompare(a[0])).map(([y, count]): Suggestion => ({ text: y, kind: "year", count })),
        ];
    }, [tags, albums, days]);

    /** The suggestions follow the last word; after a space there is no word yet, so none. */
    const options = useMemo<Suggestion[]>(() => {
        if (!text.trim()) return recent.map((r) => ({ text: r, kind: "recent" }));
        const word = text.match(/(\S+)$/)?.[1].toLowerCase().replace(/^"/, "");
        if (!word) return [];
        return all.filter((s) => s.text.toLowerCase().includes(word) && s.text.toLowerCase() !== word).slice(0, MAX_SUGGESTIONS);
    }, [all, recent, text]);

    const run = (value: string) => {
        const t = value.trim();
        if (!t) return;
        setText(t);
        setRecent(saveRecent(t));
        setParams({ q: t });
    };

    /** A suggestion replaces the last word and searches at once; the trailing space lets you go on typing the next word. A recent search replaces all. */
    const pick = (s: Suggestion) => {
        if (s.kind === "recent") return run(s.text);
        const phrase = /\s/.test(s.text) ? `"${s.text}"` : s.text;
        const q = `${text.replace(/\S+$/, "")}${phrase}`;
        run(q);
        setText(`${q} `);
    };

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Autocomplete
                freeSolo
                slotProps={{ popper: { container: portalContainer.current } }}
                fullWidth
                size="small"
                options={options}
                filterOptions={(o) => o}
                getOptionLabel={(o) => (typeof o === "string" ? o : o.text)}
                inputValue={text}
                onInputChange={(_, v, reason) => reason !== "reset" && setText(v)}
                onChange={(_, v) => v && (typeof v === "string" ? run(v) : pick(v))}
                renderOption={({ key, ...props }, o) => (
                    <Box component="li" key={`${o.kind}:${o.text}`} {...props} sx={{ gap: 1.5 }}>
                        <KindIcon kind={o.kind} />
                        <ListItemText primary={o.text} secondary={o.count !== undefined ? `${o.count} photos` : undefined} />
                    </Box>
                )}
                renderInput={(p) => <TextField {...p} autoFocus={!q} placeholder="Search photos" />}
                sx={{ my: 1 }}
            />
            {!q && (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                    All the words must match. Put a capital OR, or |, between words to find photos that match either side: beach | mountain. Put - before a word to leave it out: beach -2019. Dates can be written 10.5.2006.
                </Typography>
            )}
            {isFetching && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The search is not available</Alert>}
            {data && !data.length && <Alert severity="info">No photo matches all the words (a capital OR or | between words matches either side).</Alert>}
            {data && <PhotoGrid photos={data} header={{
                        subtitle: data.length === 1 ? "1 photo" : `${data.length}${data.length >= MAX_RESULTS ? "+" : ""} photos`,
                        menu: data.length ? [{ label: `Add to ${FLASHBACK_LABEL}`, onClick: () => void addToFlashback(data.map((p) => p.id)) }] : undefined,
                    }} />}
        </Box>
    );
};
