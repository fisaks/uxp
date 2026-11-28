import { MovieCategory } from "@vid/common";
import { KIDS_PATH, MENU_ITEMS, MOVIES_PATH, TV_PATH } from "../../menu";

/** The places of the app that a search can be limited to: the library the person is looking at. */
export type SearchScope = MovieCategory;

export const SCOPE_PARAM = "scope";

const SCOPE_PATHS: Record<SearchScope, string> = { movies: MOVIES_PATH, kids: KIDS_PATH, tv: TV_PATH };

/** What the menu calls the place, e.g. "Movies". */
export const scopeLabel = (scope: SearchScope) => MENU_ITEMS.find((item) => item.path === SCOPE_PATHS[scope])?.label ?? scope;

/** The library that a page belongs to, undefined for the other pages. */
export const scopeOfPath = (pathname: string): SearchScope | undefined =>
    (Object.keys(SCOPE_PATHS) as SearchScope[]).find(
        (scope) => pathname === SCOPE_PATHS[scope] || pathname.startsWith(`${SCOPE_PATHS[scope]}/`)
    );

/** The library that the address of the search page is limited to, undefined for everything. */
export const scopeOfParams = (params: URLSearchParams): SearchScope | undefined => {
    const value = params.get(SCOPE_PARAM);
    return (Object.keys(SCOPE_PATHS) as SearchScope[]).find((scope) => scope === value);
};
