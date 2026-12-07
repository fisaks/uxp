import { canonicalLanguage } from "./languages";

/** The usual edition labels of a film, offered next to free text. The film's normal file is "Theatrical" in the selector, so it is not one of them. */
export const EDITION_LABELS = ["Special Edition", "Extended Edition", "Director's Cut", "Unrated", "Remastered"];

/** The edition label that makes a title the film's normal file, filed without a label. */
export const THEATRICAL = "Theatrical";

/** The label of a film's title in a rip of several titles: none for the normal file ("Theatrical"), else the trimmed text; empty text is no label either. */
export const editionLabel = (edition: string | undefined): string | undefined => {
    const label = edition?.trim();
    return !label || label.toLowerCase() === THEATRICAL.toLowerCase() ? undefined : label;
};

/** The audio languages a film or episode is kept in, besides its original language. */
export const DEFAULT_AUDIO_LANGUAGES = ["eng", "swe"];
/** The subtitle languages that are wanted by default. */
export const DEFAULT_SUBTITLE_LANGUAGES = ["eng", "swe", "fin"];

/** What the choice needs of an audio track: a scanned disc stream and an ffprobe stream both fit. */
export type AudioCandidate = { language?: string; channels?: number };

/** The key of a track's language: all tracks with no (or `und`) language are one group, as any of them may be anything. */
const groupOf = (track: AudioCandidate): string => (!track.language || track.language === "und" ? "" : canonicalLanguage(track.language));

/**
 * The audio tracks to keep, the original language first, which makes it the default: a Korean film is heard in Korean, and only the
 * subtitles change. Of each wanted language one track is kept, the one with the most channels (the first of equals), so commentary and
 * stereo duplicates drop. The tracks with no language are one group and are kept too. `originalLanguage` is the three-letter code of the
 * film's language; when it is not known, or the source has no such track, the first track is taken for the original, as discs list it first.
 */
export const selectAudio = <T extends AudioCandidate>(tracks: T[], options: { originalLanguage?: string | null; wanted: string[] }): T[] => {
    if (tracks.length === 0) {
        return [];
    }
    const original = options.originalLanguage ? canonicalLanguage(options.originalLanguage) : undefined;
    const originalGroup = original && tracks.some((track) => groupOf(track) === original) ? original : groupOf(tracks[0]);
    const wanted = new Set(["", originalGroup, ...options.wanted.map(canonicalLanguage)]);

    const best = new Map<string, T>();
    for (const track of tracks) {
        const group = groupOf(track);
        const kept = best.get(group);
        if (wanted.has(group) && (!kept || (track.channels ?? 0) > (kept.channels ?? 0))) {
            best.set(group, track);
        }
    }
    const kept = tracks.filter((track) => best.get(groupOf(track)) === track);
    const first = kept.find((track) => groupOf(track) === originalGroup);
    return first ? [first, ...kept.filter((track) => track !== first)] : kept;
};
