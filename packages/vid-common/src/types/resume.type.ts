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
