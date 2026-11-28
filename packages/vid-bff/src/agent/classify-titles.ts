import { ClassifiedDisc, ClassifiedTitle, DiscKind, DiscScan, DiscTitle } from "@vid/common";

/** A film is at least this long: 60 min (3 600 s). */
const MIN_FEATURE_SECONDS = 60 * 60;
/** The second longest title of a film is shorter than this share of the feature. A longer one makes it a disc of episodes. */
const MAX_SECOND_TO_FIRST = 0.6;
/** An episode is at least this long: 10 min (600 s). Shorter titles are extras. */
const MIN_EPISODE_SECONDS = 10 * 60;
/** An episode is within these factors of the typical episode of the disc (a double-length pilot still counts). */
const EPISODE_MIN_FACTOR = 0.5;
const EPISODE_MAX_FACTOR = 2.2;
/** Two durations are the same when they differ by less than this share or this many seconds, whichever is more. */
const SAME_DURATION_SHARE = 0.01;
const SAME_DURATION_SECONDS = 3;

const sameDuration = (a: number, b: number, count = 1) => Math.abs(a - b) <= Math.max(SAME_DURATION_SECONDS * count, SAME_DURATION_SHARE * Math.max(a, b));

const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
};

/** Two titles with the same duration (to the second) and the same number of chapters are taken to be the same content. */
const duplicateKey = (title: DiscTitle) => `${Math.round(title.durationSeconds)}:${title.chapters}`;

/**
 * Titles with the duration and chapters of an earlier one repeat it (a Blu-ray lists the same film under several playlists).
 * The earlier title stays, and the others point to it.
 */
const findDuplicates = (titles: DiscTitle[]): Map<number, number> => {
    const duplicates = new Map<number, number>();
    const firstOfKind = new Map<string, number>();
    for (const title of titles) {
        const key = duplicateKey(title);
        const first = firstOfKind.get(key);
        if (first === undefined) {
            firstOfKind.set(key, title.index);
        } else {
            duplicates.set(title.index, first);
        }
    }
    return duplicates;
};

/** The title that is all of a run of the titles after one another in one: play-all of a DVD. */
const findPlayAll = (titles: DiscTitle[]): Set<number> => {
    const playAll = new Set<number>();
    for (const candidate of titles) {
        const others = titles.filter((t) => t.index !== candidate.index && t.durationSeconds >= MIN_EPISODE_SECONDS);
        for (let start = 0; start < others.length; start++) {
            let sum = 0;
            for (let end = start; end < others.length; end++) {
                sum += others[end].durationSeconds;
                if (end > start && sameDuration(candidate.durationSeconds, sum, end - start + 1)) {
                    playAll.add(candidate.index);
                }
            }
        }
    }
    return playAll;
};

/**
 * Suggests what each title of a disc is, and what kind of disc it is. Only a suggestion: the user confirms before anything is ripped.
 * The order is: repeats first, then play-all titles, then films (one long title) or episodes (several of about the same length).
 */
export const classifyTitles = (scan: DiscScan): ClassifiedDisc => {
    const duplicates = findDuplicates(scan.titles);
    const unique = scan.titles.filter((t) => !duplicates.has(t.index));
    const playAll = findPlayAll(unique);
    const candidates = unique.filter((t) => !playAll.has(t.index)).sort((a, b) => b.durationSeconds - a.durationSeconds);

    let kind: DiscKind = "unknown";
    const roles = new Map<number, ClassifiedTitle["role"]>();
    const [longest, second] = candidates;
    if (longest && longest.durationSeconds >= MIN_FEATURE_SECONDS && (!second || second.durationSeconds < longest.durationSeconds * MAX_SECOND_TO_FIRST)) {
        kind = "movie";
        roles.set(longest.index, "main");
    } else {
        const long = candidates.filter((t) => t.durationSeconds >= MIN_EPISODE_SECONDS);
        if (long.length >= 2) {
            const typical = median(long.map((t) => t.durationSeconds));
            for (const t of long) {
                if (t.durationSeconds >= typical * EPISODE_MIN_FACTOR && t.durationSeconds <= typical * EPISODE_MAX_FACTOR) {
                    roles.set(t.index, "episode");
                }
            }
            kind = roles.size >= 2 ? "series" : "unknown";
            if (kind === "unknown") {
                roles.clear();
            }
        }
    }

    const titles = scan.titles.map((title): ClassifiedTitle => {
        if (duplicates.has(title.index)) {
            return { ...title, role: "duplicate", duplicateOf: duplicates.get(title.index) };
        }
        if (playAll.has(title.index)) {
            return { ...title, role: "playAll" };
        }
        return { ...title, role: roles.get(title.index) ?? "extra" };
    });
    return { ...scan, kind, titles };
};
