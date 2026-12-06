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
/** The episodes of a play-all add up to its length within this many seconds (a real one: 0 s, a double-length pilot next to two episodes: 6 s). */
const PLAY_ALL_SECONDS = 1;
/** ... and to its size within this share (a real one: 0.0045 %, the pilot: 0.16 %). */
const PLAY_ALL_SIZE_SHARE = 0.0002;
/** The two versions of a film (e.g. a stereo playlist next to the feature) differ in length by less than this many seconds (Drive Angry: 4 s). */
const SAME_FILM_SECONDS = 10;
/** Two titles this long and within this share of each other next to a longer one are episodes (a double-length pilot), not extras of a film. */
const EPISODE_PAIR_MIN_SECONDS = 20 * 60;
const EPISODE_PAIR_SHARE = 0.1;

const median = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
};

/**
 * Two titles with the same duration (to the second), the same number of chapters and the same size in bytes are taken to be the same content.
 * Two episodes of the same length and chapters are not the same bytes.
 */
const duplicateKey = (title: DiscTitle) => `${Math.round(title.durationSeconds)}:${title.chapters}:${title.sizeBytes}`;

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

/** Whether two of the titles are of about the same length, and long enough to be episodes. */
const hasEpisodePair = (titles: DiscTitle[]) =>
    titles.some((a, i) =>
        titles.some(
            (b, j) =>
                j > i &&
                Math.min(a.durationSeconds, b.durationSeconds) >= EPISODE_PAIR_MIN_SECONDS &&
                Math.abs(a.durationSeconds - b.durationSeconds) <= EPISODE_PAIR_SHARE * Math.max(a.durationSeconds, b.durationSeconds)
        )
    );

/** The most audio channels of any stream of the title. */
const maxAudioChannels = (title: DiscTitle) =>
    Math.max(0, ...title.streams.filter((s) => s.type === "audio").map((s) => s.channels ?? 0));

/** Of two versions of a film, the better one: more audio channels, then more bytes. */
const betterVersion = (a: DiscTitle, b: DiscTitle) => {
    const channels = maxAudioChannels(a) - maxAudioChannels(b);
    return channels !== 0 ? channels > 0 : a.sizeBytes >= b.sizeBytes;
};

/** The titles that are all of a run of the titles after one another in one (play-all of a DVD), with the titles of each run. */
const findPlayAll = (titles: DiscTitle[]): Map<number, number[]> => {
    const playAll = new Map<number, number[]>();
    for (const candidate of titles) {
        const others = titles.filter((t) => t.index !== candidate.index && t.durationSeconds >= MIN_EPISODE_SECONDS);
        for (let start = 0; start < others.length; start++) {
            let sum = 0;
            let sumBytes = 0;
            for (let end = start; end < others.length; end++) {
                sum += others[end].durationSeconds;
                sumBytes += others[end].sizeBytes;
                if (
                    end > start &&
                    Math.abs(candidate.durationSeconds - sum) <= PLAY_ALL_SECONDS &&
                    Math.abs(candidate.sizeBytes - sumBytes) <= PLAY_ALL_SIZE_SHARE * candidate.sizeBytes
                ) {
                    playAll.set(
                        candidate.index,
                        others.slice(start, end + 1).map((t) => t.index)
                    );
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
    const playAll = findPlayAll(scan.titles);
    // Two episodes can have the same length and chapters: a title that a play-all needs to add up is an episode, not a repeat.
    const parts = new Set([...playAll.values()].flat());
    const duplicates = findDuplicates(scan.titles.filter((t) => !parts.has(t.index)));
    const unique = scan.titles.filter((t) => !duplicates.has(t.index));
    const candidates = unique.filter((t) => !playAll.has(t.index)).sort((a, b) => b.durationSeconds - a.durationSeconds);

    let kind: DiscKind = "unknown";
    const roles = new Map<number, ClassifiedTitle["role"]>();
    const versionOf = new Map<number, number>();
    let [longest, second] = candidates;
    // A film with a second version (the same length and chapters, another playlist): the better one stands for both.
    const twins = candidates.filter(
        (t) => t !== longest && t.chapters === longest?.chapters && Math.abs(t.durationSeconds - longest.durationSeconds) <= SAME_FILM_SECONDS
    );
    if (longest && longest.durationSeconds >= MIN_FEATURE_SECONDS && twins.length === 1) {
        const [twin] = twins;
        const others = candidates.filter((t) => t !== longest && t !== twin);
        if (others.every((t) => t.durationSeconds < longest.durationSeconds * MAX_SECOND_TO_FIRST) && !hasEpisodePair(others)) {
            const [better, worse] = betterVersion(longest, twin) ? [longest, twin] : [twin, longest];
            versionOf.set(worse.index, better.index);
            longest = better;
            second = others[0];
        }
    }
    if (
        longest &&
        longest.durationSeconds >= MIN_FEATURE_SECONDS &&
        (!second || second.durationSeconds < longest.durationSeconds * MAX_SECOND_TO_FIRST) &&
        !hasEpisodePair(candidates.filter((t) => t !== longest && !versionOf.has(t.index)))
    ) {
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
        if (versionOf.has(title.index)) {
            return { ...title, role: "duplicate", duplicateOf: versionOf.get(title.index) };
        }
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
