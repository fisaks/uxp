import axios from "axios";
import { createWriteStream } from "fs";
import { mkdir, rename, rm } from "fs/promises";
import path from "path";
import { pipeline } from "stream/promises";
import { MovieDetails } from "@vid/common";
import { movieConfig } from "./movie.config";

export type TmdbKind = "movie" | "tv";

/** What TMDB knows of a film or a series. */
export type TmdbEntry = {
    id: number;
    title: string;
    originalTitle: string;
    year: number | null;
    overview: string | null;
    rating: number | null;
    posterPath: string | null;
    /** Only an entry fetched with `get` has them. */
    details?: MovieDetails;
};

type TmdbCredits = {
    cast?: { id: number; name: string; character?: string }[];
    crew?: { id: number; name: string; job: string }[];
};

type TmdbResponseEntry = {
    id: number;
    belongs_to_collection?: { id: number; name: string } | null;
    title?: string;
    name?: string;
    original_title?: string;
    original_name?: string;
    release_date?: string;
    first_air_date?: string;
    overview?: string;
    vote_average?: number;
    poster_path?: string | null;
    tagline?: string;
    runtime?: number;
    episode_run_time?: number[];
    original_language?: string;
    genres?: { name: string }[];
    credits?: TmdbCredits;
    videos?: { results: { site: string; type: string; key: string; official?: boolean }[] };
    release_dates?: { results: { iso_3166_1: string; release_dates: { certification: string }[] }[] };
    content_ratings?: { results: { iso_3166_1: string; rating: string }[] };
    created_by?: { id: number; name: string }[];
    networks?: { name: string }[];
    number_of_seasons?: number;
    number_of_episodes?: number;
};

/** TMDB credits run to hundreds of minor roles, so only the first of the billing order is kept. */
const CAST_LIMIT = 20;

/** The countries whose age rating is used, the first that has one. */
const CERTIFICATION_COUNTRIES = ["FI", "US"];

const IMAGE_BASE = "https://image.tmdb.org/t/p/w342";

const http = axios.create({
    baseURL: "https://api.themoviedb.org/3",
    timeout: 15000,
    headers: { Authorization: `Bearer ${movieConfig.tmdbToken}` },
});

const toEntry = (entry: TmdbResponseEntry): TmdbEntry => {
    const title = entry.title ?? entry.name ?? "";
    const date = entry.release_date ?? entry.first_air_date;
    return {
        id: entry.id,
        title,
        originalTitle: entry.original_title ?? entry.original_name ?? title,
        year: date ? Number(date.slice(0, 4)) || null : null,
        overview: entry.overview || null,
        // TMDB gives 0 for an entry nobody has rated.
        rating: entry.vote_average ? Math.round(entry.vote_average * 10) / 10 : null,
        posterPath: entry.poster_path ?? null,
    };
};

const certificationOf = (entry: TmdbResponseEntry): string | null => {
    for (const country of CERTIFICATION_COUNTRIES) {
        const rating =
            entry.content_ratings?.results.find((result) => result.iso_3166_1 === country)?.rating ||
            entry.release_dates?.results.find((result) => result.iso_3166_1 === country)?.release_dates.find((release) => release.certification)?.certification;
        if (rating) {
            return rating;
        }
    }
    return null;
};

/** The official trailer when there is one, else any YouTube trailer. */
const trailerOf = (entry: TmdbResponseEntry): string | null => {
    const trailers = entry.videos?.results.filter((video) => video.site === "YouTube" && video.type === "Trailer") ?? [];
    return (trailers.find((video) => video.official) ?? trailers[0])?.key ?? null;
};

const personIdsOf = (entry: TmdbResponseEntry, kind: TmdbKind): Record<string, number> => {
    const directors = kind === "movie" ? (entry.credits?.crew ?? []).filter((member) => member.job === "Director") : [];
    const people = [...(entry.credits?.cast ?? []).slice(0, CAST_LIMIT), ...directors, ...(entry.created_by ?? [])];
    return Object.fromEntries(people.map(({ id, name }) => [name, id]));
};

const toDetails = (entry: TmdbResponseEntry, kind: TmdbKind): MovieDetails => ({
    tagline: entry.tagline || null,
    runtimeMinutes: (kind === "movie" ? entry.runtime : entry.episode_run_time?.[0]) || null,
    certification: certificationOf(entry),
    originalLanguage: entry.original_language ?? null,
    trailerKey: trailerOf(entry),
    genres: entry.genres?.map((genre) => genre.name) ?? [],
    cast: (entry.credits?.cast ?? []).slice(0, CAST_LIMIT).map(({ name, character }) => ({ name, character: character ?? "" })),
    directors: kind === "movie" ? [...new Set((entry.credits?.crew ?? []).filter((member) => member.job === "Director").map((member) => member.name))] : [],
    creators: kind === "tv" ? (entry.created_by?.map((creator) => creator.name) ?? []) : [],
    personIds: personIdsOf(entry, kind),
    collection: kind === "movie" && entry.belongs_to_collection ? { id: entry.belongs_to_collection.id, name: entry.belongs_to_collection.name } : null,
    network: entry.networks?.[0]?.name ?? null,
    firstAirDate: kind === "tv" ? entry.first_air_date || null : null,
    seasons: entry.number_of_seasons ?? null,
    episodes: entry.number_of_episodes ?? null,
});

/** The posters have a file each, named by kind and TMDB id, because a film and a series can have the same id. */
export const posterFileName = (kind: TmdbKind, id: number) => `${kind}-${id}.jpg`;

/** The TMDB API. Every call throws when TMDB cannot be reached or refuses the token. */
export const tmdbClient = {
    available: (): boolean => movieConfig.tmdbToken !== undefined,

    async search(kind: TmdbKind, query: string): Promise<TmdbEntry[]> {
        const { data } = await http.get<{ results: TmdbResponseEntry[] }>(`/search/${kind}`, { params: { query, language: "en-US", include_adult: false } });
        return data.results.map(toEntry);
    },

    /** The entry with its details: the credits, the age rating and the trailer come in the same call. */
    async get(kind: TmdbKind, id: number): Promise<TmdbEntry> {
        const append = kind === "movie" ? "credits,release_dates,videos" : "credits,content_ratings,videos";
        const { data } = await http.get<TmdbResponseEntry>(`/${kind}/${id}`, { params: { language: "en-US", append_to_response: append } });
        return { ...toEntry(data), details: toDetails(data, kind) };
    },

    /** The episodes of a season. Throws when TMDB has no such season. */
    async season(id: number, season: number): Promise<{ number: number; name: string; runtimeMinutes: number | null }[]> {
        const { data } = await http.get<{ episodes: { episode_number: number; name: string; runtime: number | null }[] }>(`/tv/${id}/season/${season}`, { params: { language: "en-US" } });
        return data.episodes.map((episode) => ({ number: episode.episode_number, name: episode.name, runtimeMinutes: episode.runtime || null }));
    },

    /** Saves the poster in the posters folder, written to a temporary file first so a half poster is never left. */
    async downloadPoster(kind: TmdbKind, entry: TmdbEntry): Promise<string | undefined> {
        if (!entry.posterPath) {
            return undefined;
        }
        const name = posterFileName(kind, entry.id);
        const target = path.join(movieConfig.postersDir, name);
        const temporary = `${target}.tmp`;
        await mkdir(movieConfig.postersDir, { recursive: true });
        try {
            const { data } = await axios.get(`${IMAGE_BASE}${entry.posterPath}`, { responseType: "stream", timeout: 15000 });
            await pipeline(data, createWriteStream(temporary));
            await rename(temporary, target);
        } catch (error) {
            await rm(temporary, { force: true });
            throw error;
        }
        return name;
    },
};
