import { MovieItem } from "@vid/common";

export type FilmCollection = { id: number; name: string; films: MovieItem[] };

/** The films by year, the title breaking a tie. */
export const byYear = (a: MovieItem, b: MovieItem) => (a.year ?? 0) - (b.year ?? 0) || a.title.localeCompare(b.title);

/** The collections of the films, only those with two or more of them: a collection with one film is no collection to browse. */
export const collectionsOf = (items: MovieItem[]): FilmCollection[] => {
    const map = new Map<number, FilmCollection>();
    for (const item of items) {
        const collection = item.details?.collection;
        if (!collection) continue;
        const entry = map.get(collection.id) ?? { id: collection.id, name: collection.name, films: [] };
        entry.films.push(item);
        map.set(collection.id, entry);
    }
    return [...map.values()].filter((c) => c.films.length >= 2).map((c) => ({ ...c, films: c.films.sort(byYear) })).sort((a, b) => a.name.localeCompare(b.name));
};
