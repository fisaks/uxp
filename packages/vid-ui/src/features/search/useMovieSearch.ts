import { useMemo } from "react";
import { MovieItem, MovieSearchQuery } from "@vid/common";
import { useGetMovieItemsQuery, useSearchMoviesQuery } from "../movie/movie.api";
import { useSettledQuery } from "./useSearchDebounce";

/** The items of the ids, in the order of the ids. An episode stands for its series: a series is in the list once, as its best matching episode. */
const itemsOfIds = (ids: string[], items: MovieItem[]): MovieItem[] => {
    const byId = new Map(items.map((item) => [item.id, item]));
    const seen = new Set<string>();
    return ids.flatMap((id) => {
        const item = byId.get(id);
        const key = item?.series ?? id;
        if (!item || seen.has(key)) return [];
        seen.add(key);
        return item;
    });
};

/**
 * The films and the series that match the words, best first. Undefined while there are no words or no answer yet; a failed search
 * has no answer.
 */
export const useMovieSearch = (query: string): MovieItem[] | undefined => {
    const settled = useSettledQuery(query);
    const { data: ids } = useSearchMoviesQuery({ q: settled }, { skip: !settled });
    const { data: items } = useGetMovieItemsQuery(undefined);
    return useMemo(() => (query && ids && items ? itemsOfIds(ids, items) : undefined), [query, ids, items]);
};

/** The films and the series that match the words and the filters of the search page, best first. Undefined until there is an answer, and when skipped. */
export const useFilteredMovieSearch = (query: MovieSearchQuery, skip: boolean): { found: MovieItem[] | undefined; failed: boolean } => {
    const { data: ids, isError } = useSearchMoviesQuery(query, { skip });
    const { data: items } = useGetMovieItemsQuery(undefined);
    // A skipped query can still hold the answer of the one before it.
    const found = useMemo(() => (!skip && ids && items ? itemsOfIds(ids, items) : undefined), [skip, ids, items]);
    return { found, failed: isError };
};
