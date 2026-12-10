/** Where a user stopped in a film or an episode. `deviceId` is the Chromecast or group, the player tab or the inline player it was played on. */
export type ResumeEntry = {
    itemId: string;
    positionSec: number;
    durationSec: number;
    deviceId: string;
    /** Milliseconds since the epoch. */
    updatedAt: number;
};

/** At this share of the film watched it counts as finished: the entry is removed instead of resuming at the credits. */
export const RESUME_FINISHED_SHARE = 0.9;

/** What the browser tells while it plays: the inline player of a page, or the player tab. A Chromecast is followed by the BFF itself. */
export type ResumeReportParams = { itemId: string };
export type ResumeReportRequest = Pick<ResumeEntry, "positionSec" | "durationSec" | "deviceId">;

/** The id the inline player of a page has among the places a video plays, where a Chromecast has its device id and the player tab `player-tab`. */
export const INLINE_PLAYER_ID = "inline";

/** What a user can continue: where they stopped, the one played last first, and the episode played last of each series by series name. */
export type ResumeState = {
    entries: ResumeEntry[];
    lastEpisodes: Record<string, string>;
    /** The autoplay of the next episode the user has set on a series, by series name. A series that is not here follows the default, which is on. */
    seriesAutoplay: Record<string, boolean>;
    /** The default of the user for the series that are not in `seriesAutoplay`. */
    autoplayNext: boolean;
};

/** `autoplay` null goes back to the default of the user. */
export type SeriesAutoplayRequest = { series: string; autoplay: boolean | null };

/** The default of the user for the autoplay of the next episode. */
export type AutoplayNextRequest = { autoplay: boolean };
