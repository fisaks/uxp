import {
    canonicalLanguage, ClassifiedDisc, DEFAULT_AUDIO_LANGUAGES, DEFAULT_SUBTITLE_LANGUAGES, DiscMatch, DiscPlan, PlanWarning, SeasonEpisode, TitlePlan,
} from "@vid/common";
import { runtimeFits } from "./identify-disc";

/** What this disc's own jobs already have of its titles, by title: they are not ripped again, and an episode keeps its number. */
export type OwnItems = Map<number, { episode?: number }>;

/** The plan for a film: the feature (the main title, or else the longest) is ripped, nothing else, unless this disc has ripped it already. */
const filmTitles = (disc: ClassifiedDisc, own: OwnItems): TitlePlan[] => {
    const feature =
        disc.titles.find((title) => title.role === "main") ?? [...disc.titles].sort((a, b) => b.durationSeconds - a.durationSeconds)[0];
    return disc.titles.map((title) => ({ index: title.index, selected: title.index === feature?.index && !own.has(title.index) }));
};

/** Why an episode is not free: another plan has claimed it, or the library has it. Undefined when it is free. Without an episode it asks about a film. */
export type EpisodeTaken = (episode?: number) => "claim" | "library" | undefined;

/**
 * The plan for a series: the titles that look like episodes, in disc order, get the lowest episodes of the season that are free. A title
 * that this disc has an item for keeps its episode and is not ripped again; the episodes of those items are not given to another title.
 */
const seriesTitles = (disc: ClassifiedDisc, taken: EpisodeTaken, own: OwnItems): TitlePlan[] => {
    let next = 1;
    const used = new Set([...own.values()].flatMap((item) => (item.episode === undefined ? [] : [item.episode])));
    return disc.titles.map((title) => {
        const item = own.get(title.index);
        if (item) {
            return { index: title.index, selected: false, episode: item.episode };
        }
        if (title.role !== "episode") {
            return { index: title.index, selected: false };
        }
        while (taken(next) || used.has(next)) {
            next++;
        }
        return { index: title.index, selected: true, episode: next++ };
    });
};

/** What the user should look at in the titles of a plan. A film only has the warning that it is taken: it is checked by its runtime when the candidates are listed. */
export const checkPlan = (
    disc: ClassifiedDisc,
    plan: Pick<DiscPlan, "match" | "season" | "episodes" | "titles">,
    labelSeason: number | undefined,
    taken: EpisodeTaken
): PlanWarning[] => {
    if (plan.match.kind !== "tv") {
        const warnings: PlanWarning[] = [];
        const by = taken();
        if (by) {
            warnings.push({ type: "filmTaken", by });
        }
        // With several titles each one says which edition it is; "Theatrical" is the normal file. Two titles may not be the same edition.
        const selected = plan.titles.filter((title) => title.selected);
        const editions = new Set<string>();
        for (const { index, edition } of selected.length > 1 ? selected : []) {
            const label = edition?.trim().toLowerCase();
            if (!label) {
                warnings.push({ type: "noEdition", title: index });
            } else if (editions.has(label)) {
                warnings.push({ type: "duplicateEdition", edition: edition as string });
            }
            editions.add(label ?? "");
        }
        return warnings;
    }
    const warnings: PlanWarning[] = [];
    const seen = new Set<number>();
    for (const { index, episode } of plan.titles.filter((title) => title.selected)) {
        if (episode === undefined) {
            warnings.push({ type: "noEpisode", title: index });
            continue;
        }
        if (seen.has(episode)) {
            warnings.push({ type: "duplicateEpisode", episode });
        }
        seen.add(episode);
        const by = taken(episode);
        if (by) {
            warnings.push({ type: "episodeTaken", title: index, episode, by });
        }
        const known = plan.episodes.find((candidate) => candidate.number === episode);
        const title = disc.titles.find((candidate) => candidate.index === index);
        if (plan.episodes.length > 0 && !known) {
            warnings.push({ type: "unknownEpisode", title: index, episode });
        } else if (known && title && known.runtimeMinutes !== null && !runtimeFits(title.durationSeconds, known.runtimeMinutes)) {
            warnings.push({
                type: "runtime",
                title: index,
                episode,
                titleMinutes: Math.round(title.durationSeconds / 60),
                episodeMinutes: known.runtimeMinutes,
            });
        }
    }
    if (labelSeason !== undefined && plan.season !== undefined && labelSeason !== plan.season) {
        warnings.push({ type: "labelSeason", label: labelSeason, chosen: plan.season });
    }
    return warnings;
};

/** The languages (ISO 639-2) of the audio or subtitle streams on the disc. */
const languagesOnDisc = (disc: ClassifiedDisc, type: "audio" | "subtitles"): Set<string> =>
    new Set(disc.titles.flatMap((title) => title.streams.filter((stream) => stream.type === type && stream.language).map((stream) => canonicalLanguage(stream.language as string))));

/** The audio languages a plan starts with: the original language of the match and the default ones, as far as the disc has them. The original is always there. */
const defaultAudioLanguages = (disc: ClassifiedDisc, match: DiscMatch): string[] => {
    const onDisc = languagesOnDisc(disc, "audio");
    return [...new Set([...(match.originalLanguage ? [match.originalLanguage] : []), ...DEFAULT_AUDIO_LANGUAGES.filter((language) => onDisc.has(language))])];
};

/** The subtitle languages a plan starts with: the default ones the disc has. The others stay unticked in the plan (nothing can make them yet). */
const defaultSubtitleLanguages = (disc: ClassifiedDisc): string[] => {
    const onDisc = languagesOnDisc(disc, "subtitles");
    return DEFAULT_SUBTITLE_LANGUAGES.filter((language) => onDisc.has(language));
};

/** The plan for a chosen match. A film is confirmed at once; a series waits for the user. */
export const buildPlan = (
    disc: ClassifiedDisc,
    match: DiscMatch,
    season: number | undefined,
    episodes: SeasonEpisode[],
    taken: EpisodeTaken,
    labelSeason: number | undefined,
    own: OwnItems
): DiscPlan => {
    const titles = match.kind === "movie" ? filmTitles(disc, own) : seriesTitles(disc, taken, own);
    const plan = {
        match,
        season: match.kind === "tv" ? season : undefined,
        episodes,
        titles,
        audioLanguages: defaultAudioLanguages(disc, match),
        subtitleLanguages: defaultSubtitleLanguages(disc),
    };
    return { ...plan, warnings: checkPlan(disc, plan, labelSeason, taken), confirmed: match.kind === "movie" };
};
