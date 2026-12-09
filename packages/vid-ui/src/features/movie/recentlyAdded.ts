import { MovieItem } from "@vid/common";
import { useMemo } from "react";
import { useGetMovieItemsQuery } from "./movie.api";
import { moviePath, seriesPath } from "./movieSections";
import { groupSeries } from "./series";

/** How long a film or an episode counts as new after the library first saw it. Shortened from 30 while the whole library is still seeded from file times. */
export const RECENT_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export const isRecentlyAdded = (item: MovieItem, now = Date.now()) => now - item.addedAt < RECENT_DAYS * DAY_MS;

/** One tile of the Recently added page: a film, or the new episodes of one season of a series. */
export type RecentEntry = {
    key: string;
    /** The film or series name. */
    name: string;
    /** The item whose poster the tile shows. */
    item: MovieItem;
    to: string;
    caption: string;
    addedAt: number;
};

/** The films and the new episodes of the last 30 days, the newest first. The new episodes of a season are one entry. */
export const useRecentlyAdded = (): RecentEntry[] | undefined => {
    const { data: movies } = useGetMovieItemsQuery("movies");
    const { data: kids } = useGetMovieItemsQuery("kids");
    const { data: tv } = useGetMovieItemsQuery("tv");
    return useMemo(() => {
        if (!movies || !kids || !tv) return undefined;
        const now = Date.now();
        const films: RecentEntry[] = [
            ...movies.filter((i) => isRecentlyAdded(i, now)).map((item) => ({ item, category: "movies" as const })),
            ...kids.filter((i) => isRecentlyAdded(i, now)).map((item) => ({ item, category: "kids" as const })),
        ].map(({ item, category }) => ({
            key: item.id,
            name: item.title,
            item,
            to: moviePath(category, item.id),
            caption: item.year?.toString() ?? "",
            addedAt: item.addedAt,
        }));
        const seasons: RecentEntry[] = groupSeries(tv).flatMap((series) =>
            series.seasons.flatMap(({ season, episodes }) => {
                const fresh = episodes.filter((e) => isRecentlyAdded(e, now));
                if (fresh.length === 0) return [];
                const count = `${fresh.length} new ${fresh.length === 1 ? "episode" : "episodes"}`;
                return [
                    {
                        key: `${series.name}/${season}`,
                        name: series.name,
                        item: series.episodes[0],
                        to: seriesPath(series.name),
                        caption: `${season === 0 ? "Specials" : `Season ${season}`} · ${count}`,
                        addedAt: Math.max(...fresh.map((e) => e.addedAt)),
                    },
                ];
            }),
        );
        return [...films, ...seasons].sort((a, b) => b.addedAt - a.addedAt);
    }, [movies, kids, tv]);
};
