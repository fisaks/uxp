import { MovieItem, RankedSubtitleCandidate, SubtitleCandidate } from "@vid/common";
import { cutOf, cutOfLabel, labelWords, runtimeOf } from "./subtitle-edition";

/** A subtitle made for 25 fps video fits a PAL rip as it is. */
const PAL_FPS = 25;
/** A running time within 5% of the video's is the same cut (PAL speed-up is 4%); one off by more than 8% is another cut. */
const SAME_RUNTIME = 0.05;
const OTHER_RUNTIME = 0.08;

/** What the choice knows of the video: only a film with several editions has a cut to match, the running time is always of use. */
export type PickTarget = Pick<MovieItem, "edition" | "editions" | "durationSeconds">;

/** How a subtitle fits the cut of the video: the score (+3M for the same cut, -3M for another, +1M for a word of the edition label, and by the running time the release gives +2M, or -3M when it is off by more than 8%), and what it was made of. */
const editionFit = (c: SubtitleCandidate, target: PickTarget): { score: number } & Pick<RankedSubtitleCandidate, "sameCut" | "runtime"> => {
    let score = 0;
    let sameCut: boolean | undefined;
    let runtime: RankedSubtitleCandidate["runtime"];
    if (target.editions) {
        const cut = cutOf(c.release);
        if (cut !== undefined) {
            sameCut = cut === cutOfLabel(target.edition);
            score += sameCut ? 3_000_000 : -3_000_000;
        }
        const release = c.release.toLowerCase();
        if (labelWords(target.edition).some((word) => release.includes(word))) {
            score += 1_000_000;
        }
    }
    const seconds = runtimeOf(c.release);
    if (seconds !== undefined && target.durationSeconds > 0) {
        const off = Math.abs(seconds - target.durationSeconds) / target.durationSeconds;
        runtime = { seconds, fits: off <= OTHER_RUNTIME };
        score += off <= SAME_RUNTIME ? 2_000_000 : off > OTHER_RUNTIME ? -3_000_000 : 0;
    }
    return { score, sameCut, runtime };
};

/** Machine translations are not used unless there is nothing else. A subtitle split over several CDs holds only part of the film, so it comes last. Then the cut of the video, then trusted uploaders, then how well it is rated and how often it is downloaded. */
const rank = (c: SubtitleCandidate, target: PickTarget): RankedSubtitleCandidate => {
    const { score: fit, sameCut, runtime } = editionFit(c, target);
    const score =
        (c.discs > 1 ? 0 : 10_000_000) +
        (c.machineTranslated ? 0 : 1_000_000) +
        fit +
        (c.trusted ? 100_000 : 0) +
        (c.fps === PAL_FPS ? 10_000 : 0) +
        Math.min(c.rating, 10) * 500 +
        Math.min(c.downloads, 499);
    return { ...c, score: score / 1_000_000, sameCut, runtime };
};

/** All the candidates with their score, the best first. */
export const rankCandidates = (candidates: SubtitleCandidate[], target: PickTarget): RankedSubtitleCandidate[] =>
    candidates.map((c) => rank(c, target)).sort((a, b) => b.score - a.score);

/** The subtitle a bulk request takes: the best of the candidates that are not for the hearing impaired, or of all when there are no others. Undefined when there are none. */
export const pickCandidate = (candidates: SubtitleCandidate[], target: PickTarget): SubtitleCandidate | undefined => {
    const plain = candidates.filter((c) => !c.hearingImpaired);
    return rankCandidates(plain.length > 0 ? plain : candidates, target)[0];
};
