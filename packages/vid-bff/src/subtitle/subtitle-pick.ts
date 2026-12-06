import { SubtitleCandidate } from "@vid/common";

/** A subtitle made for 25 fps video fits a PAL rip as it is. */
const PAL_FPS = 25;

/** Machine translations are not used unless there is nothing else. A subtitle split over several CDs holds only part of the film, so it comes last. Then trusted uploaders, then how well it is rated and how often it is downloaded. */
const score = (c: SubtitleCandidate): number =>
    (c.discs > 1 ? 0 : 10_000_000) + (c.machineTranslated ? 0 : 1_000_000) + (c.trusted ? 100_000 : 0) + (c.fps === PAL_FPS ? 10_000 : 0) + Math.min(c.rating, 10) * 500 + Math.min(c.downloads, 499);

/** The subtitle a bulk request takes: the best of the candidates that are not for the hearing impaired, or of all when there are no others. Undefined when there are none. */
export const pickCandidate = (candidates: SubtitleCandidate[]): SubtitleCandidate | undefined => {
    const plain = candidates.filter((c) => !c.hearingImpaired);
    const pool = plain.length > 0 ? plain : candidates;
    return [...pool].sort((a, b) => score(b) - score(a))[0];
};
