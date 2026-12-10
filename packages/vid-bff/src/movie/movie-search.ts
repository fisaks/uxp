import { SearchIndexSettings } from "@uxp/bff-common";
import { MOVIE_SEARCH_INDEX, MovieItem, MovieSearchDoc, MovieSearchQuery } from "@vid/common";
import { LibrarySearch, meiliEnv } from "../search/library-search";

const SETTINGS: SearchIndexSettings = {
    primaryKey: "id",
    searchableAttributes: ["title", "series", "year", "collection", "directors", "creators", "cast", "genres", "overview"],
    filterableAttributes: ["cast", "directors", "creators", "genres"],
};

const toDoc = (item: MovieItem): MovieSearchDoc => ({
    id: item.id,
    title: item.title,
    series: item.series ?? "",
    year: item.year ? String(item.year) : "",
    overview: item.overview ?? "",
    genres: item.details?.genres ?? [],
    cast: item.details?.cast.map((member) => member.name) ?? [],
    directors: item.details?.directors ?? [],
    creators: item.details?.creators ?? [],
    collection: item.details?.collection?.name ?? "",
});

const quote = (value: string) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/** The Meilisearch filter of the query: every person and every genre must match. */
export const toFilter = ({ person = [], genre = [] }: MovieSearchQuery): string[] => [
    ...person.map((name) => `(cast = ${quote(name)} OR directors = ${quote(name)} OR creators = ${quote(name)})`),
    ...genre.map((name) => `genres = ${quote(name)}`),
];

/** The search of the movies, which are the truth for their index. */
export const movieSearch = (items: () => MovieItem[]) =>
    new LibrarySearch({ index: MOVIE_SEARCH_INDEX, settings: SETTINGS, what: "movie items", docs: () => items().map(toDoc) }, meiliEnv());
