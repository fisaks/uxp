import { ClassifiedDisc, DiscMatch, DiscPlan, PlanWarning, SeasonEpisode, TitlePlan } from "@vid/common";
import { runtimeFits } from "./identify-disc";

/** The plan for a film: the feature (the main title, or else the longest) is ripped, nothing else. */
const filmTitles = (disc: ClassifiedDisc): TitlePlan[] => {
    const feature =
        disc.titles.find((title) => title.role === "main") ?? [...disc.titles].sort((a, b) => b.durationSeconds - a.durationSeconds)[0];
    return disc.titles.map((title) => ({ index: title.index, selected: title.index === feature?.index }));
};

/** The plan for a series: the titles that look like episodes, in disc order, get the episodes of the season from `firstEpisode` on. */
const seriesTitles = (disc: ClassifiedDisc, firstEpisode: number): TitlePlan[] => {
    let next = firstEpisode;
    return disc.titles.map((title) =>
        title.role === "episode" ? { index: title.index, selected: true, episode: next++ } : { index: title.index, selected: false }
    );
};

/** What the user should look at in the titles of a plan. Only a series has any: a film is checked by its runtime when the candidates are listed. */
export const checkPlan = (
    disc: ClassifiedDisc,
    plan: Pick<DiscPlan, "match" | "season" | "episodes" | "titles">,
    labelSeason: number | undefined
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

/** The plan for a chosen match. A film is confirmed at once; a series waits for the user. */
export const buildPlan = (
    disc: ClassifiedDisc,
    match: DiscMatch,
    season: number | undefined,
    episodes: SeasonEpisode[],
    firstEpisode: number,
    labelSeason: number | undefined
): DiscPlan => {
    const titles = match.kind === "movie" ? filmTitles(disc) : seriesTitles(disc, firstEpisode);
    const plan = { match, season: match.kind === "tv" ? season : undefined, episodes, titles };
    return { ...plan, warnings: checkPlan(disc, plan, labelSeason), confirmed: match.kind === "movie" };
};
