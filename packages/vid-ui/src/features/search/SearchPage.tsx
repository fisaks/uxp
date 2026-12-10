import { Alert, Box, Chip, CircularProgress, Stack, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { MovieCategory, MovieItem } from "@vid/common";
import React, { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ClipTile } from "../home-video/ClipTile";
import { useGetClipsQuery } from "../home-video/home-video.api";
import { useGetMovieItemsQuery } from "../movie/movie.api";
import { moviePath, MovieSectionCategory, seriesPath } from "../movie/movieSections";
import { MovieTile } from "../movie/MovieTile";
import { groupSeries } from "../movie/series";
import { Sort, sortEntries } from "../movie/sortEntries";
import { SortPicker } from "../movie/SortPicker";
import { TmdbAttribution } from "../movie/TmdbAttribution";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useRestoreScroll } from "../shared/useRestoreScroll";
import { SEARCH_PARAM } from "./SearchBox";
import { SCOPE_PARAM, scopeLabel, scopeOfParams } from "./searchScope";
import { useClipSearch } from "./useClipSearch";
import { useFilteredMovieSearch } from "./useMovieSearch";

export const PERSON_PARAM = "person";
export const GENRE_PARAM = "genre";

const HOME_VIDEOS_ORDER = 1;
const POSTER_GRID = "repeat(auto-fill, minmax(150px, 1fr))";
const CLIP_GRID = "repeat(auto-fill, minmax(200px, 1fr))";

type SectionProps = { title: string; order: number; count: number; columns: string; children: React.ReactNode };

const Section: React.FC<SectionProps> = ({ title, order, count, columns, children }) => (
    <Box sx={{ mb: 3, order }}>
        <Typography variant="h6" sx={{ mb: 1 }}>
            {title}{" "}
            <Typography component="span" variant="body2" color="text.secondary">
                {count}
            </Typography>
        </Typography>
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: columns }}>{children}</Box>
    </Box>
);

/**
 * The results of a search: the films, the kids films, the series and the home videos that match the words and the filters of the address.
 * The words and every actor, director or genre are chips that are taken away one by one. Several values of one filter all have to match.
 * The actors and the genres filter films and series only, so home videos are searched by the words alone.
 */
export const SearchPage: React.FC = () => {
    const [params, setParams] = useSearchParams();
    const q = (params.get(SEARCH_PARAM) ?? "").trim();
    const person = params.getAll(PERSON_PARAM);
    const genre = params.getAll(GENRE_PARAM);
    const hasFilter = person.length > 0 || genre.length > 0;
    const nothingAsked = !q && !hasFilter;
    const scope = scopeOfParams(params);
    const [sort, setSort] = useState<Sort>({ field: "rank", direction: "asc" });
    // The library stays on the switch after "Everything" was chosen, so that it can be chosen again.
    const lastScope = useRef(scope);
    if (scope) lastScope.current = scope;
    const switchScope = lastScope.current;

    const { found, failed } = useFilteredMovieSearch({ q: q || undefined, person, genre }, nothingAsked);
    const { data: allItems } = useGetMovieItemsQuery(undefined);
    const clipIds = useClipSearch(hasFilter || scope ? "" : q);
    const { data: clips } = useGetClipsQuery();
    useRestoreScroll(found !== undefined);

    const sortItems = (items: MovieItem[]) =>
        sortEntries(
            items.map((item) => ({ name: item.title, addedAt: item.addedAt, item })),
            sort
        ).map((entry) => entry.item);
    const films = useMemo(
        () => sortItems((found ?? []).filter((item) => item.category === "movies" && (!scope || scope === "movies"))),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [found, scope, sort]
    );
    const kids = useMemo(
        () => sortItems((found ?? []).filter((item) => item.category === "kids" && (!scope || scope === "kids"))),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [found, scope, sort]
    );
    const series = useMemo(() => {
        if (scope && scope !== "tv") return [];
        const names = new Set((found ?? []).flatMap((item) => item.series ?? []));
        const ranked = groupSeries(allItems ?? [])
            .filter(({ name }) => names.has(name))
            .sort((a, b) => [...names].indexOf(a.name) - [...names].indexOf(b.name));
        return sortEntries(
            ranked.map((s) => ({ name: s.name, addedAt: Math.max(...s.episodes.map((e) => e.addedAt)), item: s.episodes[0], series: s })),
            sort
        ).map((entry) => entry.series);
    }, [found, allItems, scope, sort]);
    const foundClips = useMemo(() => {
        const byId = new Map((clips ?? []).map((clip) => [clip.id, clip]));
        return (clipIds ?? []).flatMap((id) => byId.get(id) ?? []);
    }, [clips, clipIds]);

    const remove = (name: string, value: string) =>
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                const rest = next.getAll(name).filter((v) => v !== value);
                next.delete(name);
                rest.forEach((v) => next.append(name, v));
                return next;
            },
            { replace: true }
        );

    const setScope = (value: string | null) =>
        setParams(
            (current) => {
                const next = new URLSearchParams(current);
                if (value) next.set(SCOPE_PARAM, value);
                else next.delete(SCOPE_PARAM);
                return next;
            },
            { replace: true }
        );

    // As in the dropdown of the search box: the library the person came from first, then the home videos, then the rest.
    const orderOf = (category: MovieCategory) => (category === switchScope ? 0 : 2);

    const total = films.length + kids.length + series.length + foundClips.length;
    const loading = !nothingAsked && !failed && found === undefined;

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            {switchScope && (
                <ToggleButtonGroup
                    exclusive
                    size="small"
                    color="primary"
                    value={scope ?? "all"}
                    onChange={(_, value: string | null) => value && setScope(value === "all" ? null : value)}
                    sx={{
                        mb: 2,
                        "& .MuiToggleButton-root": { color: "text.primary", borderColor: "text.secondary" },
                        "& .MuiToggleButton-root.Mui-selected": {
                            bgcolor: "primary.main",
                            color: "primary.contrastText",
                            "&:hover": { bgcolor: "primary.dark" },
                        },
                    }}
                >
                    <ToggleButton value={switchScope}>{scopeLabel(switchScope)}</ToggleButton>
                    <ToggleButton value="all">Everything</ToggleButton>
                </ToggleButtonGroup>
            )}
            <Stack direction="row" flexWrap="wrap" alignItems="center" sx={{ gap: 1, mb: 2 }}>
                {q && <Chip label={`"${q}"`} onDelete={() => remove(SEARCH_PARAM, q)} />}
                {person.map((name) => (
                    <Chip key={`person-${name}`} label={name} color="primary" onDelete={() => remove(PERSON_PARAM, name)} />
                ))}
                {genre.map((name) => (
                    <Chip key={`genre-${name}`} label={name} color="secondary" onDelete={() => remove(GENRE_PARAM, name)} />
                ))}
                {!loading && !nothingAsked && (
                    <Typography variant="body2" color="text.secondary">
                        {total} {total === 1 ? "result" : "results"}
                    </Typography>
                )}
                {!nothingAsked && !loading && total > 0 && (
                    <Box sx={{ ml: "auto" }}>
                        <SortPicker sort={sort} onChange={setSort} withRank />
                    </Box>
                )}
            </Stack>
            {nothingAsked && <Typography color="text.secondary">Type in the search box to find films, series and home videos.</Typography>}
            {loading && <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />}
            {!nothingAsked && !loading && total === 0 && found && <Typography color="text.secondary">Nothing found.</Typography>}
            <Box sx={{ display: "flex", flexDirection: "column" }}>
                {films.length > 0 && (
                    <Section title="Films" order={orderOf("movies")} count={films.length} columns={POSTER_GRID}>
                        {films.map((item) => (
                            <MovieTile key={item.id} item={item} to={moviePath(item.category as MovieSectionCategory, item.id)} />
                        ))}
                    </Section>
                )}
                {series.length > 0 && (
                    <Section title="Series" order={orderOf("tv")} count={series.length} columns={POSTER_GRID}>
                        {series.map(({ name, episodes }) => (
                            <MovieTile
                                key={name}
                                item={episodes[0] as MovieItem}
                                to={seriesPath(name)}
                                title={name}
                                caption={`${episodes.length} ${episodes.length === 1 ? "episode" : "episodes"}`}
                            />
                        ))}
                    </Section>
                )}
                {kids.length > 0 && (
                    <Section title="Kids" order={orderOf("kids")} count={kids.length} columns={POSTER_GRID}>
                        {kids.map((item) => (
                            <MovieTile key={item.id} item={item} to={moviePath("kids", item.id)} />
                        ))}
                    </Section>
                )}
                {foundClips.length > 0 && (
                    <Section title="Home videos" order={HOME_VIDEOS_ORDER} count={foundClips.length} columns={CLIP_GRID}>
                        {foundClips.map((clip) => (
                            <ClipTile key={clip.id} clip={clip} />
                        ))}
                    </Section>
                )}
            </Box>
            {found && found.length > 0 && <TmdbAttribution />}
            {failed && <Alert severity="error">The search failed.</Alert>}
        </Box>
    );
};
