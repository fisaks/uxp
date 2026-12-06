import { canonicalLanguage, DEFAULT_SUBTITLE_LANGUAGES, MovieItem, SubtitleDownload } from "@vid/common";

const WAITING = ["queued", "searching", "downloading", "waiting-for-quota"];

export const hasSubtitle = (item: MovieItem, language: string) =>
    item.subtitles.some((s) => s.language && canonicalLanguage(s.language) === language);

export const isSubtitleQueued = (downloads: SubtitleDownload[], item: MovieItem, language: string) =>
    downloads.some((d) => d.item === item.id && d.language === language && WAITING.includes(d.state));

/** The wanted languages that some of the items have no subtitle in and no download waiting for. Nothing for an item without a TMDB entry. */
export const missingLanguages = (items: MovieItem[], downloads: SubtitleDownload[]) =>
    DEFAULT_SUBTITLE_LANGUAGES.filter((language) =>
        items.some((i) => i.tmdbId !== null && !hasSubtitle(i, language) && !isSubtitleQueued(downloads, i, language))
    );
