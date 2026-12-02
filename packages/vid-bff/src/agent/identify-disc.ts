import { ClassifiedDisc, DiscIdentity, DiscMatch, toIso639_2 } from "@vid/common";
import { TmdbEntry, tmdbClient, TmdbKind } from "../movie/tmdb-client";
import { parseDiscLabel } from "./disc-label";

/** How many search results of each kind get their runtime looked up. */
const MAX_CANDIDATES = 5;
/** A runtime fits within this many minutes or this share of it, whichever is more. */
const RUNTIME_TOLERANCE_MINUTES = 3;
const RUNTIME_TOLERANCE_SHARE = 0.03;
/** A PAL disc runs 25 frames a second for 24, so it is 4 % shorter than the film. */
const PAL_FACTOR = 1.04;

const TMDB_ADDRESS = /themoviedb\.org\/(movie|tv)\/(\d+)/i;

/** Where the user gave a TMDB address, the entry it names. */
export const parseTmdbAddress = (text: string): { kind: TmdbKind; id: number } | undefined => {
    const match = TMDB_ADDRESS.exec(text);
    return match ? { kind: match[1].toLowerCase() as TmdbKind, id: Number(match[2]) } : undefined;
};

/** How many minutes a feature of this length (seconds) is off a film of this runtime, as it is or after the PAL speed-up, whichever is nearer. */
const runtimeGap = (featureSeconds: number, runtimeMinutes: number): number => {
    const minutes = featureSeconds / 60;
    return Math.min(Math.abs(minutes - runtimeMinutes), Math.abs(minutes * PAL_FACTOR - runtimeMinutes));
};

/** True when a feature of this length (seconds) is the film of this runtime, as it is or after the PAL speed-up. */
export const runtimeFits = (featureSeconds: number, runtimeMinutes: number | null): boolean =>
    runtimeMinutes !== null &&
    runtimeGap(featureSeconds, runtimeMinutes) <= Math.max(RUNTIME_TOLERANCE_MINUTES, RUNTIME_TOLERANCE_SHARE * runtimeMinutes);

const toMatch = (kind: TmdbKind, entry: TmdbEntry, feature: number | undefined): DiscMatch => {
    const runtimeMinutes = entry.details?.runtimeMinutes ?? null;
    return {
        tmdbId: entry.id,
        kind,
        title: entry.title,
        year: entry.year,
        overview: entry.overview,
        posterPath: entry.posterPath,
        runtimeMinutes,
        seasons: kind === "tv" ? (entry.details?.seasons ?? null) : null,
        originalLanguage: toIso639_2(entry.details?.originalLanguage),
        runtimeFits: kind === "movie" && feature !== undefined && runtimeFits(feature, runtimeMinutes),
    };
};

/** The feature of a film disc: the main title, or else the longest. */
const featureSeconds = (disc: ClassifiedDisc): number | undefined => {
    const main = disc.titles.find((title) => title.role === "main") ?? disc.titles[0];
    return main?.durationSeconds;
};

/** What the disc probably is, from a season in the label or the look of its titles. The search covers both kinds anyway: the guess can be wrong. */
const expectedKind = (disc: ClassifiedDisc, season?: number): TmdbKind | undefined =>
    season !== undefined || disc.kind === "series" ? "tv" : disc.kind === "movie" ? "movie" : undefined;

/** What the disc says about itself, best first: the name a Blu-ray gives itself, the name MakeMKV gives, the label of the volume. */
export const labelTexts = (disc: ClassifiedDisc, label: string | undefined, title: string | undefined): string[] =>
    [title, disc.name, label].filter((text, index, all): text is string => !!text && all.indexOf(text) === index);

/**
 * Who the disc is. Each text is searched in turn, and the first with a result counts. The identity is `sure` only when one candidate
 * has exactly the title searched for and (for a film) a runtime that fits the feature; anything else is left to the user.
 */
export const identifyDisc = async (disc: ClassifiedDisc, texts: string[]): Promise<DiscIdentity> => {
    const feature = featureSeconds(disc);
    for (const text of texts) {
        const parsed = parseDiscLabel(text);
        if (parsed.title.length < 2) {
            continue;
        }
        const matches = await search(expectedKind(disc, parsed.season), parsed.title, feature);
        if (matches.length > 0) {
            const sure = sureMatch(parsed.title, matches, expectedKind(disc, parsed.season));
            // The sure candidate is the first, so a plan can be made of it without asking.
            return {
                state: "done",
                query: parsed.title,
                sure: !!sure,
                matches: sure ? [sure, ...matches.filter((match) => match !== sure)] : matches,
                season: parsed.season,
                disc: parsed.disc,
            };
        }
    }
    return { state: "done", query: texts[0] ? parseDiscLabel(texts[0]).title : "", sure: false, matches: [] };
};

/** The entry of TMDB with this id, as a candidate for the disc. */
export const fetchMatch = async (disc: ClassifiedDisc, kind: TmdbKind, id: number): Promise<DiscMatch> =>
    toMatch(kind, await tmdbClient.get(kind, id), featureSeconds(disc));

/** The entry of a TMDB address the user gave. */
export const identifyByAddress = async (disc: ClassifiedDisc, address: { kind: TmdbKind; id: number }): Promise<DiscIdentity> => {
    const match = await fetchMatch(disc, address.kind, address.id);
    return { state: "done", query: match.title, sure: false, matches: [match], manual: true };
};

/** What a text the user typed finds. Never sure: the user looked. */
export const identifyByText = async (disc: ClassifiedDisc, text: string): Promise<DiscIdentity> => {
    const parsed = parseDiscLabel(text);
    const matches = await search(expectedKind(disc, parsed.season), parsed.title || text, featureSeconds(disc));
    return { state: "done", query: parsed.title || text, sure: false, matches, season: parsed.season, disc: parsed.disc, manual: true };
};

const search = async (expected: TmdbKind | undefined, query: string, feature: number | undefined): Promise<DiscMatch[]> => {
    const lists = await Promise.all(
        (["movie", "tv"] as TmdbKind[]).map(async (kind) => {
            const found = (await tmdbClient.search(kind, query)).slice(0, MAX_CANDIDATES);
            return Promise.all(found.map(async (entry) => toMatch(kind, await tmdbClient.get(kind, entry.id), feature)));
        })
    );
    // The expected kind comes first, in it a film that fits (the nearest runtime first), then the order TMDB gave (the sort is stable).
    const gap = (match: DiscMatch) =>
        match.runtimeFits && feature !== undefined && match.runtimeMinutes !== null
            ? runtimeGap(feature, match.runtimeMinutes)
            : Number.MAX_SAFE_INTEGER;
    return lists
        .flat()
        .sort(
            (a, b) =>
                Number(a.kind !== expected && expected !== undefined) - Number(b.kind !== expected && expected !== undefined) ||
                gap(a) - gap(b)
        );
};

/** Letters and digits only, so a label without spaces (`BABYLON5`) equals the title (`Babylon 5`). */
const squash = (text: string) =>
    text
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "");

/** The candidate that is surely the disc, or undefined. */
const sureMatch = (query: string, matches: DiscMatch[], expected: TmdbKind | undefined): DiscMatch | undefined => {
    const named = matches.find((match) => squash(match.title) === squash(query) && (expected === undefined || match.kind === expected));
    if (!named) {
        return undefined;
    }
    if (named.kind === "tv") {
        // Several series can share a title (remakes): only the first TMDB lists is trusted.
        return named.tmdbId === matches.find((match) => match.kind === "tv")?.tmdbId ? named : undefined;
    }
    return named.runtimeFits && matches.filter((match) => match.runtimeFits).length === 1 ? named : undefined;
};
