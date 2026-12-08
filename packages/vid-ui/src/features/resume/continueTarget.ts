import { MovieItem, ResumeState } from "@vid/common";
import { Series } from "../movie/series";

/** What Continue plays: the clips to queue, the first from `positionSec`, and where the user played it last (unknown when it is not recorded). */
export type ContinueTarget = {
    clipIds: string[];
    positionSec: number;
    deviceId?: string;
};

/** A film or clip the user left in the middle, or nothing when they have not started it or have finished it. */
export const itemTarget = ({ entries }: ResumeState, itemId: string): ContinueTarget | undefined => {
    const entry = entries.find((e) => e.itemId === itemId);
    return entry && { clipIds: [entry.itemId], positionSec: entry.positionSec, deviceId: entry.deviceId };
};

/** The episodes to play from this one to the end of the series. Specials are left out unless the play starts on one. */
export const episodesFrom = (series: Series, startId: string): MovieItem[] => {
    const start = series.episodes.find((e) => e.id === startId);
    const order = series.episodes.filter((e) => e.season !== 0 || start?.season === 0);
    return start ? order.slice(order.indexOf(start)) : [];
};

/**
 * The episode the user left off at, or the one after it when they finished it (a finished episode has no entry, so its
 * place of play is not known). Nothing for a series not started, or finished to its last episode.
 */
export const seriesTarget = (state: ResumeState, series: Series): ContinueTarget | undefined => {
    const lastId = state.lastEpisodes[series.name];
    if (!lastId) return undefined;
    const entry = state.entries.find((e) => e.itemId === lastId);
    if (entry) return { clipIds: episodesFrom(series, lastId).map((e) => e.id), positionSec: entry.positionSec, deviceId: entry.deviceId };
    const [, next] = episodesFrom(series, lastId);
    return next && { clipIds: episodesFrom(series, next.id).map((e) => e.id), positionSec: 0 };
};
