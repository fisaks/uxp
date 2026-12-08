import { MovieCategory } from "@vid/common";
import { KIDS_PATH, MOVIES_PATH, TV_PATH } from "../../menu";

/** The categories that have a list page of their own, and where it is. */
export type MovieSectionCategory = Exclude<MovieCategory, "tv">;

export const MOVIE_SECTION_PATHS: Record<MovieSectionCategory, string> = { movies: MOVIES_PATH, kids: KIDS_PATH };

/** The page of a film. `edition` is the id of an edition other than the default, which the page then opens on. */
export const moviePath = (category: MovieSectionCategory, id: string, edition?: string) =>
    `${MOVIE_SECTION_PATHS[category]}/items/${id}${edition ? `?edition=${edition}` : ""}`;

export const seriesPath = (series: string) => `${TV_PATH}/series/${encodeURIComponent(series)}`;
