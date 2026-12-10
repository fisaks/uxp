import { AppErrorV2, AppLogger, tryReadJsonFile, writeJsonFile } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import {
    MovieAudioTrack,
    MovieCategory,
    MovieDetails,
    MovieEdition,
    MovieItem,
    MovieItemUpdate,
    MovieMatchCandidate,
    MovieSubtitle,
    MovieCopyState,
    PlaybackChoiceKind,
    PlaybackDefaults,
} from "@vid/common";
import { readdir } from "fs/promises";
import path from "path";
import { homeVideoConfig } from "../home-video/home-video.config";
import { MetadataStore } from "../metadata-store";
import { PlaybackChoiceStore, UserChoices } from "./playback-choice-store";
import { movieConfig } from "./movie.config";
import { pickMatch } from "./movie-matcher";
import { audioCopyState, cancelAudioCopy, prepareAudioCopy } from "./audio-remux";
import { movieSearch } from "./movie-search";
import { markDefaultEditions, ScannedItem, scanCategory } from "./movie-scanner";
import { posterFileName, TmdbEntry, tmdbClient, TmdbKind } from "./tmdb-client";
import { moveToTrash } from "./trash";
import { scanTracker } from "../library/scan-tracker";

const SCAN_CACHE_FILE = "movie-scan.json";

/** The metadata the user has set on an item. `year` null is a year the user cleared. The audio and subtitle choices are per user, see `PlaybackChoiceStore`. */
type MovieMetadata = {
    title?: string;
    year?: number | null;
};

/**
 * The TMDB entry of a film or a series. A null `tmdbId` is a "no match" the user has chosen, which is not looked up again.
 * The fields are those of the entry at the time it was matched.
 */
type MovieMatch = {
    tmdbId: number | null;
    /** Where the entry is. Missing in matches made before TV entries for films existed: then it is `kindOf` the item. */
    kind?: TmdbKind;
    overview: string | null;
    rating: number | null;
    posterFile: string | null;
    /** Missing in matches made before the details were kept: they are fetched at the next load. Without `personIds` they are fetched again for them. */
    details?: MovieDetails;
};

/** Pause between two TMDB calls, as TMDB asks for a modest rate. */
const TMDB_PAUSE_MS = 300;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const kindOf = (item: ScannedItem): TmdbKind => (item.kind === "episode" ? "tv" : "movie");

/** The TMDB list of the match of an item. */
const matchKind = (item: ScannedItem, match: MovieMatch | undefined): TmdbKind => match?.kind ?? kindOf(item);

/** An episode has the match of its series, so all its episodes share one entry. */
const matchKey = (item: ScannedItem): string =>
    item.kind === "episode" ? seriesKey(item.series as string) : `movie:${item.category}/${item.defaultFile}`;

const seriesKey = (series: string): string => `series:${series}`;

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });

/** The language in a name like `Film.en.vtt`, or null when the name has none (`Film.vtt`, `Film.2.vtt`). */
const languageOf = (file: string, videoFile: string): string | null => {
    const stem = videoFile.slice(0, videoFile.length - path.extname(videoFile).length);
    const code = file.slice(stem.length + 1, file.length - ".vtt".length);
    if (!code || /^\d+$/.test(code)) {
        return null;
    }
    try {
        return languageNames.of(code) ? code : null;
    } catch {
        return null;
    }
};

const subtitlesOf = (scanned: ScannedItem): MovieSubtitle[] => {
    const unlabelled = scanned.subtitleFiles.filter((file) => languageOf(file, scanned.file) === null).length;
    let numbered = 0;
    return scanned.subtitleFiles.map((file, index) => {
        const language = languageOf(file, scanned.file);
        const downloadedFileId = scanned.subtitleOrigins[index] ?? null;
        if (language) {
            return { index, label: languageNames.of(language) ?? language, language, downloadedFileId };
        }
        numbered++;
        return { index, label: unlabelled > 1 ? `Subtitles ${numbered}` : "Subtitles", language: null, downloadedFileId };
    });
};

const CHANNEL_LAYOUTS: Record<number, string> = { 1: "mono", 2: "stereo", 6: "5.1", 8: "7.1" };

const languageName = (code: string): string => {
    try {
        return languageNames.of(code) ?? code;
    } catch {
        return code;
    }
};

/**
 * What the player shows for each audio track: the language and the title the file gives it ("Swedish · Commentary"). A track that
 * names neither is "Unknown language", as a number says nothing. The channel layout is added when it is not stereo, and always to
 * a track that names neither. Tracks that end up with the same label are numbered.
 */
const audioTracksOf = (scanned: ScannedItem): MovieAudioTrack[] => {
    const labels = scanned.audioTracks.map(({ language, channels, title }) => {
        const name = [language && languageName(language), title].filter(Boolean).join(" · ") || "Unknown language";
        const layout = CHANNEL_LAYOUTS[channels] ?? `${channels} ch`;
        const named = language !== null || title !== null;
        return named && channels === 2 ? name : `${name} (${layout})`;
    });
    return labels.map((label, index) => {
        const sameLabel = (other: string) => other === label;
        // The place among the tracks with this label, from 1.
        const place = labels.slice(0, index + 1).filter(sameLabel).length;
        return { index, label: labels.filter(sameLabel).length > 1 ? `${label} ${place}` : label };
    });
};

/** Whether two language codes are the same language, as `swe` of a track and `sv` of a subtitle file are. */
const sameLanguage = (a: string, b: string): boolean => languageName(a) === languageName(b);

/** The audio track that plays: the one the user chose for the item, else the language chosen for the series or by default, else the first. */
const audioOf = (scanned: ScannedItem, { item, series, defaults }: UserChoices): number => {
    // A track the file no longer has is not used.
    if (item?.audio !== undefined && item.audio < scanned.audioTracks.length) {
        return item.audio;
    }
    const language = series?.audioLanguage ?? defaults.audioLanguage;
    const index = language ? scanned.audioTracks.findIndex((track) => track.language && sameLanguage(track.language, language)) : -1;
    return Math.max(index, 0);
};

/** The subtitle that shows: the one the user chose for the item (null is Off), else the language chosen for the series or by default, else none. */
const subtitleOf = (scanned: ScannedItem, { item, series, defaults }: UserChoices): number | null => {
    if (item?.subtitle === null) {
        return null;
    }
    if (item?.subtitle !== undefined && item.subtitle < scanned.subtitleFiles.length) {
        return item.subtitle;
    }
    const language = series?.subtitleLanguage !== undefined ? series.subtitleLanguage : defaults.subtitleLanguage;
    const index = language
        ? scanned.subtitleFiles.findIndex((file) => {
              const fileLanguage = languageOf(file, scanned.file);
              return fileLanguage && sameLanguage(fileLanguage, language);
          })
        : -1;
    return index >= 0 ? index : null;
};

const toItem = (
    scanned: ScannedItem,
    /** The metadata of the default edition, where the title and the year of a film are kept for all its editions. */
    film: MovieMetadata | undefined,
    editions: MovieEdition[] | null,
    choices: UserChoices,
    match: MovieMatch | undefined,
    posters: Set<string>
): MovieItem => ({
    id: scanned.id,
    category: scanned.category,
    kind: scanned.kind,
    title: film?.title ?? scanned.title,
    year: film?.year !== undefined ? film.year : scanned.year,
    series: scanned.series,
    season: scanned.season,
    episode: scanned.episode,
    file: scanned.file,
    edition: scanned.edition,
    editions,
    durationSeconds: scanned.durationSeconds,
    width: scanned.width,
    height: scanned.height,
    sizeBytes: scanned.sizeBytes,
    addedAt: scanned.firstSeenMs,
    subtitles: subtitlesOf(scanned),
    audioTracks: audioTracksOf(scanned),
    audio: audioOf(scanned, choices),
    subtitle: subtitleOf(scanned, choices),
    tmdbId: match?.tmdbId ?? null,
    tmdbKind: match?.tmdbId != null ? matchKind(scanned, match) : null,
    overview: match?.overview ?? null,
    rating: match?.rating ?? null,
    details: match?.details ?? null,
    hasPoster: match?.posterFile != null && posters.has(match.posterFile),
});

/** The runtime to sort by: a file with no known runtime goes last. */
const runtimeOrder = (durationSeconds: number): number => (durationSeconds > 0 ? durationSeconds : Infinity);

/** The films that have two or more editions, with their editions by the file of the default one. The default is first, then the others by runtime, shortest first, and by label when the runtime is the same. */
const editionsOf = (items: ScannedItem[]): Map<string, MovieEdition[]> => {
    const groups = new Map<string, ScannedItem[]>();
    for (const item of items.filter((candidate) => candidate.kind === "movie")) {
        const key = `${item.category}/${item.defaultFile}`;
        groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    const editions = new Map<string, MovieEdition[]>();
    for (const [key, group] of groups) {
        if (group.length > 1) {
            const sorted = [...group].sort(
                (a, b) =>
                    Number(a.file !== a.defaultFile) - Number(b.file !== b.defaultFile) ||
                    runtimeOrder(a.durationSeconds) - runtimeOrder(b.durationSeconds) ||
                    (a.edition ?? "").localeCompare(b.edition ?? "")
            );
            editions.set(
                key,
                sorted.map((item) => ({ id: item.id, label: item.edition ?? "Theatrical" }))
            );
        }
    }
    return editions;
};

/** The movies: what the scan finds in the folders of the categories, with the metadata the user has set. */
export class MovieService {
    private scanned = new Map<string, ScannedItem>();
    /** The editions of the films that have two or more, by the file of the default edition, the default first. */
    private editionsByDefault = new Map<string, MovieEdition[]>();
    private readonly store = new MetadataStore<MovieMetadata>("movie", movieConfig.metadataFile);
    private readonly choices = new PlaybackChoiceStore(movieConfig.playbackChoiceFile);
    private readonly matches = new MetadataStore<MovieMatch>("movie match", movieConfig.matchFile);
    /** The poster files that are in the posters folder. */
    private posters = new Set<string>();
    readonly search = movieSearch(() => this.list());

    async load(): Promise<void> {
        await this.store.load();
        await this.choices.load();
        await this.search.start();
        await this.matches.load();
        this.posters = new Set(await readdir(movieConfig.postersDir).catch(() => []));
        if (!movieConfig.metadataFile) {
            AppLogger.info(undefined, { message: "VID_MEDIA_ROOT is not set, the movies are empty" });
            return;
        }
        await this.scan();
    }

    private scanning = false;

    /** Looks at the folders of the categories again, which is what finds new files. A scan that is already running is not started twice. */
    async scan(): Promise<void> {
        if (this.scanning) {
            return;
        }
        this.scanning = true;
        try {
            await scanTracker.track(() => this.scanFolders());
        } finally {
            this.scanning = false;
        }
    }

    private async scanFolders(): Promise<void> {
        const cacheFile = path.join(homeVideoConfig.cacheDir, SCAN_CACHE_FILE);
        const cached = (await tryReadJsonFile<ScannedItem[]>(cacheFile)) ?? [];
        const previous = new Map(cached.map((item) => [`${item.category}/${item.file}`, item]));
        const items: ScannedItem[] = [];
        for (const category of movieConfig.categories) {
            const folder = movieConfig.folder(category);
            try {
                items.push(...(await scanCategory(category, folder as string, previous)));
            } catch (error) {
                AppLogger.warn(undefined, { message: `Could not scan the ${category} folder`, error });
            }
        }
        this.scanned = new Map(items.map((item) => [item.id, item]));
        this.editionsByDefault = editionsOf(items);
        // An empty scan is not saved: the drive may just not be there, and the cache is then still good.
        if (items.length > 0) {
            await writeJsonFile(cacheFile, items, true);
        }
        AppLogger.info(undefined, { message: `Movies: ${items.length} items` });
        this.search.reindex();
        void this.matchAll();
    }

    flush(): Promise<void> {
        return Promise.all([this.store.flush(), this.choices.flush(), this.matches.flush()]).then(() => undefined);
    }

    /**
     * Looks up in TMDB every film and series that has no entry yet, and fetches the posters that are missing. What is already matched
     * is not looked up again. An entry that was not found is tried again at the next load.
     */
    private async matchAll(): Promise<void> {
        if (!tmdbClient.available() || !this.matches.canSave()) {
            AppLogger.info(undefined, { message: "TMDB matching is off: VID_TMDB_TOKEN is not set or the match file cannot be saved" });
            return;
        }
        // One item per match key: the episodes of a series share a key, and the series is looked up once, not once per episode.
        const wanted = new Map<string, ScannedItem>();
        for (const item of this.scanned.values()) {
            // The editions of a film share the match of the default one.
            if (item.file !== item.defaultFile) {
                continue;
            }
            const key = matchKey(item);
            if (!wanted.has(key)) {
                wanted.set(key, item);
            }
        }
        let found = 0;
        let notFound = 0;
        let backfilled = 0;
        for (const [key, item] of wanted) {
            const match = this.matches.getMetadata(key);
            try {
                if (match === undefined) {
                    await sleep(TMDB_PAUSE_MS);
                    const entry = await this.findEntry(item);
                    if (entry) {
                        await this.keepMatch(key, entry.kind, entry.entry);
                        found++;
                    } else {
                        notFound++;
                    }
                } else if (match.tmdbId !== null && match.details === undefined) {
                    // Matched before the details were kept: fetch them, and the poster if it is missing too.
                    await sleep(TMDB_PAUSE_MS);
                    const kind = matchKind(item, match);
                    await this.keepMatch(key, kind, await tmdbClient.get(kind, match.tmdbId));
                    backfilled++;
                } else if (match.tmdbId !== null && match.details && (match.details.personIds === undefined || match.details.collection === undefined)) {
                    // Details kept before the person ids or the collection: fetch them again for those. The rest of the match stays.
                    // When `toDetails` later keeps more of TMDB, add its check here (the field is missing) so the stored details are filled in on the next load.
                    await sleep(TMDB_PAUSE_MS);
                    const { details } = await tmdbClient.get(matchKind(item, match), match.tmdbId);
                    this.matches.updateMetadata(key, { details });
                    backfilled++;
                } else if (match.tmdbId !== null && match.posterFile && !this.posters.has(match.posterFile)) {
                    await sleep(TMDB_PAUSE_MS);
                    await this.fetchPoster(matchKind(item, match), match.tmdbId, match.posterFile);
                }
            } catch (error) {
                // TMDB cannot be reached or refuses the token: the rest would fail the same way, so the next load tries again.
                AppLogger.warn(undefined, { message: "TMDB lookup failed, matching stops until the next load", error });
                return;
            }
        }
        AppLogger.info(undefined, { message: `TMDB: ${found} matched, ${notFound} not found, ${backfilled} got details` });
        // The overviews are searched too.
        this.search.reindex();
    }

    /** The entry that surely is the item, and where it is. A film that TMDB does not list as a film may be a TV film or a miniseries there. */
    private async findEntry(item: ScannedItem): Promise<{ kind: TmdbKind; entry: TmdbEntry } | undefined> {
        const metadata = this.store.getMetadata(`${item.category}/${item.defaultFile}`);
        const title = item.kind === "episode" ? (item.series as string) : (metadata?.title ?? item.title);
        const year = item.kind === "episode" ? null : metadata?.year !== undefined ? metadata.year : item.year;
        const kinds: TmdbKind[] = item.kind === "episode" ? ["tv"] : ["movie", "tv"];
        for (const kind of kinds) {
            const picked = pickMatch(await tmdbClient.search(kind, title), title, year);
            if (picked) {
                // The search results have no details, so the entry is fetched whole.
                await sleep(TMDB_PAUSE_MS);
                return { kind, entry: await tmdbClient.get(kind, picked.id) };
            }
        }
        return undefined;
    }

    private async keepMatch(key: string, kind: TmdbKind, entry: TmdbEntry): Promise<void> {
        const posterFile = entry.posterPath ? posterFileName(kind, entry.id) : null;
        this.matches.updateMetadata(key, {
            tmdbId: entry.id,
            kind,
            overview: entry.overview,
            rating: entry.rating,
            posterFile,
            details: entry.details,
        });
        if (posterFile) {
            await this.fetchPoster(kind, entry.id, posterFile, entry);
        }
    }

    private async fetchPoster(kind: TmdbKind, id: number, posterFile: string, known?: TmdbEntry): Promise<void> {
        const entry = known ?? (await tmdbClient.get(kind, id));
        if (await tmdbClient.downloadPoster(kind, entry)) {
            this.posters.add(posterFile);
        }
    }

    /** The TMDB entries for a text, for the user to pick the right one for an item. */
    async searchEntries(id: string, query: string): Promise<MovieMatchCandidate[]> {
        const item = this.requireItem(id);
        if (!tmdbClient.available()) {
            throw new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "TMDB is not set up" });
        }
        // A film is looked for among the films first, then among the series, where TV films and miniseries are.
        const kinds: TmdbKind[] = item.kind === "episode" ? ["tv"] : ["movie", "tv"];
        const limit = kinds.length === 1 ? 10 : 6;
        const found = await this.callTmdb(async () => {
            const lists = await Promise.all(
                kinds.map(async (kind) => (await tmdbClient.search(kind, query)).slice(0, limit).map((entry) => ({ kind, entry })))
            );
            return lists.flat();
        });
        return found.map(({ kind, entry }) => ({
            tmdbId: entry.id,
            kind,
            title: entry.title,
            year: entry.year,
            overview: entry.overview,
            posterPath: entry.posterPath,
        }));
    }

    /** Sets the TMDB entry of the item (of its series for an episode), or says there is none with a null id. */
    async setMatch(id: string, tmdbId: number | null, kind?: TmdbKind, username?: string): Promise<MovieItem> {
        const item = this.requireItem(id);
        if (!this.matches.canSave()) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_READY, message: "The movie matches cannot be saved right now" });
        }
        const key = matchKey(item);
        if (tmdbId === null) {
            this.matches.updateMetadata(key, {
                tmdbId: null,
                kind: undefined,
                overview: null,
                rating: null,
                posterFile: null,
                details: undefined,
            });
        } else {
            if (!tmdbClient.available()) {
                throw new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "TMDB is not set up" });
            }
            // An episode has the series of its series; a film is where the user picked it, or where it was.
            const where = item.kind === "episode" ? "tv" : (kind ?? matchKind(item, this.matches.getMetadata(key)));
            const entry = await this.callTmdb(() => tmdbClient.get(where, tmdbId));
            await this.callTmdb(() => this.keepMatch(key, where, entry));
        }
        this.search.reindex();
        return this.toMovieItem(item, username);
    }

    private async callTmdb<T>(call: () => Promise<T>): Promise<T> {
        try {
            return await call();
        } catch (error) {
            AppLogger.warn(undefined, { message: "TMDB call failed", error });
            throw new AppErrorV2({ code: ErrorCodes.UNREACHABLE, message: "TMDB could not be reached" });
        }
    }

    private requireItem(id: string): ScannedItem {
        const item = this.scanned.get(id);
        if (!item) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such item", params: { resource: "item" } });
        }
        return item;
    }

    /** The item with the audio track and subtitle of the user; without a user, the first track and no subtitle. */
    private toMovieItem(item: ScannedItem, username?: string): MovieItem {
        return toItem(
            item,
            this.store.getMetadata(`${item.category}/${item.defaultFile}`),
            this.editionsByDefault.get(`${item.category}/${item.defaultFile}`) ?? null,
            this.choices.choices(username, `${item.category}/${item.file}`, item.kind === "episode" ? (item.series as string) : undefined),
            this.matches.getMetadata(matchKey(item)),
            this.posters
        );
    }

    /** The poster file of the item, undefined when it has none. */
    posterPath(id: string): string | undefined {
        const item = this.scanned.get(id);
        const file = item && this.matches.getMetadata(matchKey(item))?.posterFile;
        return file && this.posters.has(file) ? path.join(movieConfig.postersDir, file) : undefined;
    }

    list(category?: MovieCategory, username?: string): MovieItem[] {
        // A film is listed once, as its default edition.
        return [...this.scanned.values()]
            .filter((item) => item.file === item.defaultFile && (!category || item.category === category))
            .map((item) => this.toMovieItem(item, username));
    }

    get(id: string, username?: string): MovieItem | undefined {
        const item = this.scanned.get(id);
        return item && this.toMovieItem(item, username);
    }

    /** The item with the change made. Throws when there is no such item or the change cannot be kept. */
    update(id: string, change: MovieItemUpdate, username?: string): MovieItem {
        const item = this.requireItem(id);
        if (!this.store.canSave()) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_READY, message: "The movie metadata cannot be saved right now" });
        }
        // The title and the year are the film's, whichever edition is asked.
        this.store.updateMetadata(`${item.category}/${item.defaultFile}`, change);
        this.search.reindex();
        return this.toMovieItem(item, username);
    }

    /**
     * Sets the audio track that plays for the user from now on, at once. The copy with that track is made by `prepareCopy`, which the player asks for first.
     * Throws when there is no such item or track, or the choice cannot be kept.
     */
    async setAudio(username: string, id: string, audio: number): Promise<MovieItem> {
        const item = this.requireItem(id);
        if (audio >= item.audioTracks.length) {
            throw new AppErrorV2({
                code: ErrorCodes.NOT_FOUND,
                message: "There is no such audio track",
                params: { resource: "audio track" },
            });
        }
        this.requireChoicesSaved();
        const language = item.audioTracks[audio].language;
        if (item.kind === "episode" && language) {
            // The episodes of the series play this language, each in the track that has it.
            this.choices.setSeries(username, item.series as string, { audioLanguage: language });
            this.choices.setItem(username, `${item.category}/${item.file}`, { audio: undefined });
        } else {
            this.choices.setItem(username, `${item.category}/${item.file}`, { audio });
        }
        return this.toMovieItem(item, username);
    }

    /** Sets the subtitle that shows for the user, null for none. Throws when there is no such item or subtitle, or the choice cannot be kept. */
    setSubtitle(username: string, id: string, subtitle: number | null): MovieItem {
        const item = this.requireItem(id);
        if (subtitle !== null && subtitle >= item.subtitleFiles.length) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such subtitle", params: { resource: "subtitle" } });
        }
        this.requireChoicesSaved();
        const file = subtitle === null ? undefined : item.subtitleFiles[subtitle];
        const language = file === undefined ? null : languageOf(file, item.file);
        if (item.kind === "episode" && (subtitle === null || language)) {
            // The episodes of the series show this language, or none: each in the file that has it.
            this.choices.setSeries(username, item.series as string, { subtitleLanguage: language });
            this.choices.setItem(username, `${item.category}/${item.file}`, { subtitle: undefined });
        } else {
            this.choices.setItem(username, `${item.category}/${item.file}`, { subtitle });
        }
        return this.toMovieItem(item, username);
    }

    /** The languages the user starts every item with. */
    playbackDefaults(username: string): PlaybackDefaults {
        const { audioLanguage, subtitleLanguage } = this.choices.defaults(username);
        return { audioLanguage: audioLanguage ?? null, subtitleLanguage: subtitleLanguage ?? null };
    }

    /** Sets the languages the user starts every item with, null for the film's first track and no subtitles. Throws when the choice cannot be kept. */
    setPlaybackDefaults(username: string, { audioLanguage, subtitleLanguage }: PlaybackDefaults): PlaybackDefaults {
        this.requireChoicesSaved();
        this.choices.setDefaults(username, { audioLanguage: audioLanguage ?? undefined, subtitleLanguage: subtitleLanguage ?? undefined });
        return this.playbackDefaults(username);
    }

    /** Forgets the audio or the subtitle the user has chosen on single films, episodes and series. The defaults are kept. */
    clearPlaybackChoices(username: string, kind: PlaybackChoiceKind): void {
        this.requireChoicesSaved();
        this.choices.clear(username, kind);
    }

    private requireChoicesSaved() {
        if (!this.choices.canSave()) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_READY, message: "The audio and subtitle choices cannot be saved right now" });
        }
    }

    /**
     * Deletes an edition of a film: its file and subtitle files go to the trash for 30 days, and the film's own data (title, year, TMDB
     * entry) stays with the film. When the default edition is deleted the oldest one left becomes the default. Deleting the only edition
     * removes the film. A Chromecast queue that still has it skips it, as a file that is gone cannot be found.
     */
    removeEdition(id: string): void {
        const item = this.requireItem(id);
        if (item.kind !== "movie") {
            throw new AppErrorV2({ code: ErrorCodes.FORBIDDEN, message: "Only a film can be deleted" });
        }
        const folder = movieConfig.folder(item.category);
        if (!folder || !this.store.canSave() || !this.matches.canSave()) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_READY, message: "The movie metadata cannot be saved right now" });
        }
        const oldKey = matchKey(item);
        moveToTrash(folder, item.file);
        this.scanned.delete(id);
        const own = this.store.deleteMetadata(`${item.category}/${item.file}`);
        const rest = [...this.scanned.values()].filter(
            (other) => other.kind === "movie" && other.category === item.category && other.defaultFile === item.defaultFile
        );
        if (rest.length === 0) {
            this.matches.deleteMetadata(oldKey);
        } else if (item.file === item.defaultFile) {
            markDefaultEditions(rest);
            const next = rest[0];
            // What the film has of its own (title, year) was kept under the file of the default edition.
            if (own) {
                this.store.updateMetadata(`${next.category}/${next.defaultFile}`, own);
            }
            const match = this.matches.deleteMetadata(oldKey);
            if (match) {
                this.matches.updateMetadata(matchKey(next), match);
            }
        }
        this.editionsByDefault = editionsOf([...this.scanned.values()]);
        this.search.reindex();
    }

    /** The file of the item on disk, undefined when there is no such item. */
    filePath(id: string): string | undefined {
        const item = this.scanned.get(id);
        const folder = item && movieConfig.folder(item.category);
        return item && folder ? path.join(folder, item.file) : undefined;
    }

    /** The size of the file of the item, the number of its audio tracks and its length, undefined when there is no such item. */
    audioInfo(id: string): { sizeBytes: number; trackCount: number; durationSeconds: number } | undefined {
        const item = this.scanned.get(id);
        return item && { sizeBytes: item.sizeBytes, trackCount: item.audioTracks.length, durationSeconds: item.durationSeconds };
    }

    /** True when the audio track of the film has more than two channels, so a stereo-only device needs a downmix of it. */
    needsDownmix(id: string, audio: number): boolean {
        return (this.scanned.get(id)?.audioTracks[audio]?.channels ?? 0) > 2;
    }

    /** True when the audio track is Dolby (AC-3, E-AC-3) or has more than two channels: a browser that cannot play AC-3 needs an AAC stereo copy of it. */
    needsStereoCopy(id: string, audio: number): boolean {
        const track = this.scanned.get(id)?.audioTracks[audio];
        return !!track && (track.channels > 2 || ["ac3", "eac3"].includes(track.codec));
    }

    /**
     * Starts making the copy of the film with an audio track, after the ones asked for before, and returns where it stands. A stereo copy of a track
     * that needs none is the plain copy, and the first track as it is in the file needs no copy: that is `done`. Throws when there is no such item or track.
     */
    async prepareCopy(id: string, audio: number, stereo: boolean): Promise<MovieCopyState> {
        const item = this.requireItem(id);
        const file = this.filePath(id);
        if (audio >= item.audioTracks.length || !file) {
            throw new AppErrorV2({
                code: ErrorCodes.NOT_FOUND,
                message: "There is no such audio track",
                params: { resource: "audio track" },
            });
        }
        const downmix = stereo && this.needsStereoCopy(id, audio);
        if (audio === 0 && !downmix) {
            return { id, audio, stereo, status: "done" };
        }
        prepareAudioCopy(file, id, audio, item.sizeBytes, downmix, item.durationSeconds);
        return audioCopyState(id, audio, item.sizeBytes, downmix);
    }

    /**
     * Stops the copy of the film with an audio track that is queued or being made, and returns where it stands. Does nothing for one that is not
     * being made. Throws when somebody plays or casts the copy now: stopping it would cut the film they watch.
     */
    async cancelCopy(id: string, audio: number, stereo: boolean): Promise<MovieCopyState> {
        const item = this.requireItem(id);
        const downmix = stereo && this.needsStereoCopy(id, audio);
        if (cancelAudioCopy(id, audio, item.sizeBytes, downmix) === "in-use") {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The copy is being played, so it is not stopped" });
        }
        return audioCopyState(id, audio, item.sizeBytes, downmix);
    }

    /**
     * Where each copy of the film with an audio track stands: for every track but the first the plain copy, and the stereo copy of every
     * track a stereo-only device needs one of. The first track as it is in the file needs no copy. Throws when there is no such item.
     */
    async copyStates(id: string): Promise<MovieCopyState[]> {
        const item = this.requireItem(id);
        const wanted = item.audioTracks.flatMap((_, audio) => [
            ...(audio > 0 ? [{ audio, stereo: false }] : []),
            ...(this.needsStereoCopy(id, audio) ? [{ audio, stereo: true }] : []),
        ]);
        return Promise.all(wanted.map(({ audio, stereo }) => audioCopyState(id, audio, item.sizeBytes, stereo)));
    }

    /** The subtitle file with the number, undefined when the item has no such one. */
    subtitlePath(id: string, index: number): string | undefined {
        const item = this.scanned.get(id);
        const folder = item && movieConfig.folder(item.category);
        const file = item?.subtitleFiles[index];
        return folder && file ? path.join(folder, file) : undefined;
    }
}

export const movieService = new MovieService();
