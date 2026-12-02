import {
    canonicalLanguage, ClassifiedDisc, DEFAULT_AUDIO_LANGUAGES, DEFAULT_SUBTITLE_LANGUAGES, DiscMatch, DiscPlan, PlanWarning, SeasonEpisode, TitlePlan,
} from "@vid/common";
import { runtimeFits } from "./identify-disc";

/** The plan for a film: the feature (the main title, or else the longest) is ripped, nothing else. */
const filmTitles = (disc: ClassifiedDisc): TitlePlan[] => {
    const feature =
        disc.titles.find((title) => title.role === "main") ?? [...disc.titles].sort((a, b) => b.durationSeconds - a.durationSeconds)[0];
    return disc.titles.map((title) => ({ index: title.index, selected: title.index === feature?.index }));
};

/** Why an episode is not free: another plan has claimed it, or the library has it. Undefined when it is free. */
export type EpisodeTaken = (episode: number) => "claim" | "library" | undefined;

/** The plan for a series: the titles that look like episodes, in disc order, get the lowest episodes of the season that are free. */
const seriesTitles = (disc: ClassifiedDisc, taken: EpisodeTaken): TitlePlan[] => {
    let next = 1;
    return disc.titles.map((title) => {
        if (title.role !== "episode") {
            return { index: title.index, selected: false };
        }
        while (taken(next)) {
            next++;
        }
        return { index: title.index, selected: true, episode: next++ };
    });
};

/** What the user should look at in the titles of a plan. Only a series has any: a film is checked by its runtime when the candidates are listed. */
export const checkPlan = (
    disc: ClassifiedDisc,
    plan: Pick<DiscPlan, "match" | "season" | "episodes" | "titles">,
    labelSeason: number | undefined,
    taken: EpisodeTaken
): PlanWarning[] => {
    if (plan.match.kind !== "tv") {
        return [];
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

/** The audio languages a plan starts with: the original language of the match and the default ones, as far as the disc has them. The original is always there. */
const defaultAudioLanguages = (disc: ClassifiedDisc, match: DiscMatch): string[] => {
    const onDisc = new Set(
        disc.titles.flatMap((title) => title.streams.filter((stream) => stream.type === "audio" && stream.language).map((stream) => canonicalLanguage(stream.language as string)))
    );
    return [...new Set([...(match.originalLanguage ? [match.originalLanguage] : []), ...DEFAULT_AUDIO_LANGUAGES.filter((language) => onDisc.has(language))])];
};

/** The plan for a chosen match. A film is confirmed at once; a series waits for the user. */
export const buildPlan = (
    disc: ClassifiedDisc,
    match: DiscMatch,
    season: number | undefined,
    episodes: SeasonEpisode[],
    taken: EpisodeTaken,
    labelSeason: number | undefined
): DiscPlan => {
    const titles = match.kind === "movie" ? filmTitles(disc) : seriesTitles(disc, taken);
    const plan = {
        match,
        season: match.kind === "tv" ? season : undefined,
        episodes,
        titles,
        audioLanguages: defaultAudioLanguages(disc, match),
        subtitleLanguages: DEFAULT_SUBTITLE_LANGUAGES,
    };
    return { ...plan, warnings: checkPlan(disc, plan, labelSeason, taken), confirmed: match.kind === "movie" };
};
