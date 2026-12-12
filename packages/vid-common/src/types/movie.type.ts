import { HomeVideoStreamQuery } from "./home-video.type";

/** Which folder of the media root an item is in. */
export type MovieCategory = "movies" | "kids" | "tv";

/** Where TMDB keeps an entry: a film or a series. A TV film or a miniseries can be a series there. */
export type MovieTmdbKind = "movie" | "tv";

/** A subtitle file next to a video. */
export type MovieSubtitle = {
    /** Names the subtitle in the API: its place in the list of the item. */
    index: number;
    /** What the player shows: the language when the file name has one, else "Subtitles" (numbered when there are several). */
    label: string;
    /** The language code in the file name, when there is one. */
    language: string | null;
    /** The OpenSubtitles file id when the subtitle was downloaded (the file says so), null for any other, such as one made by ripping. Only a downloaded subtitle can be removed. */
    downloadedFileId: number | null;
};

/** An audio track of a video file. */
export type MovieAudioTrack = {
    /** Names the track in the stream route: its place among the audio tracks of the file, from 0. Track 0 is what the file plays by default. */
    index: number;
    /** What the player shows: the language when the file has one, else "Track N", with the channel layout when there are more than two channels. */
    label: string;
};

/** An actor of a film or a series, in the billing order of TMDB. */
export type MovieCastMember = {
    name: string;
    /** The role, empty when TMDB has none. */
    character: string;
};

/** What TMDB tells about a film or a series, besides the overview and the rating. */
export type MovieDetails = {
    tagline: string | null;
    /** A film's length, or the usual length of an episode. */
    runtimeMinutes: number | null;
    /** The age rating of Finland, else of the US. Null when TMDB has none. */
    certification: string | null;
    /** The language code the film or series was made in. */
    originalLanguage: string | null;
    /** The YouTube key of the trailer, null when TMDB has none. */
    trailerKey: string | null;
    genres: string[];
    /** The first 20 of the billing order. For a series, the regulars. */
    cast: MovieCastMember[];
    /** The directors of a film. Empty for a series, as its episodes have a director each. */
    directors: string[];
    /** The creators of a series. Empty for a film. */
    creators: string[];
    /** The TMDB id of each person named above. Missing for details stored before the ids were kept, and until they are fetched again. */
    personIds?: Record<string, number>;
    /** The TMDB collection a film belongs to (Terminator, a trilogy). Null for a film without one and for a series. Missing for details stored before it was kept, and until it is fetched again. */
    collection?: { id: number; name: string } | null;
    /** Only for a series. */
    network: string | null;
    firstAirDate: string | null;
    seasons: number | null;
    episodes: number | null;
};

/** One of the editions (cuts) of a film. */
export type MovieEdition = {
    /** The id of the item of the edition. */
    id: string;
    /** What the selector shows: the label of the edition, "Theatrical" for the file that has none. */
    label: string;
};

/** A film or an episode. */
export type MovieItem = {
    /** Names the item in the API: `m` and 16 hex characters made from the category and the path of its file. */
    id: string;
    category: MovieCategory;
    kind: "movie" | "episode";
    title: string;
    year: number | null;
    /** Only for an episode. */
    series: string | null;
    season: number | null;
    episode: number | null;
    /** The path of the file, relative to the folder of its category. */
    file: string;
    /** The label of the edition the file is, null for a file with no label. */
    edition: string | null;
    /** All the editions of the film, the default first, only when it has two or more. Null otherwise. */
    editions: MovieEdition[] | null;
    durationSeconds: number;
    width: number;
    height: number;
    sizeBytes: number;
    /** When the library first saw the file, in milliseconds since the epoch. */
    addedAt: number;
    subtitles: MovieSubtitle[];
    audioTracks: MovieAudioTrack[];
    /** The index of the audio track that plays, chosen by the user. 0, the first track, until one is chosen. */
    audio: number;
    /** The index of the subtitle a Chromecast shows, null for none. Set where the user picks it on a cast, and used when the film is cast again. */
    subtitle: number | null;
    /** The TMDB entry of the film, or of the series for an episode. Null when there is no match. */
    tmdbId: number | null;
    /** Which TMDB list the entry is in, null when there is no match. */
    tmdbKind: MovieTmdbKind | null;
    /** From TMDB, in English. */
    overview: string | null;
    /** From TMDB, 0 to 10. */
    rating: number | null;
    /** From TMDB. Null when there is no match, or the details are not fetched yet. */
    details: MovieDetails | null;
    /** Whether the poster can be fetched from the poster routes. */
    hasPoster: boolean;
};

/** The fields of an item that can be edited. Only the fields that are present change. */
export type MovieItemUpdate = {
    title?: string;
    year?: number | null;
};

/** A TMDB entry the user can pick for an item. */
export type MovieMatchCandidate = {
    tmdbId: number;
    kind: MovieTmdbKind;
    title: string;
    year: number | null;
    overview: string | null;
    /** The path of the poster on TMDB, for the image address `https://image.tmdb.org/t/p/<size><posterPath>`. Null when it has none. */
    posterPath: string | null;
};

export type MovieMatchQuery = {
    q: string;
};

/** The TMDB entry the user picks for an item. Null says there is no match, and it is not looked up again. */
export type MovieMatchUpdate = {
    tmdbId: number | null;
    /** Where the entry is. Left out, it is the kind the item has now (a series for an episode, else a film). */
    kind?: MovieTmdbKind;
};

export type MovieItemParams = {
    id: string;
};

export type MovieSubtitleParams = {
    id: string;
    index: number;
};

export type MovieItemsQuery = {
    category?: MovieCategory;
};

/** Where a stream can be fetched without the login cookie, for a limited time. */
export type MovieStreamLink = {
    path: string;
    expiresAt: string;
};

/** Whether the file a stream is played from is made. False while a copy with another audio track or in stereo is still being written. */
export type MovieStreamReady = {
    ready: boolean;
};

/** Where the making of a copy of a film with one audio track stands. `idle` is a copy that is not made and not being made. */
export type MovieCopyStatus = "idle" | "queued" | "copying" | "indexing" | "done" | "failed";

/** A copy of a film with one audio track: plain, or `stereo` as AAC for a device that cannot play surround sound or Dolby. */
export type MovieCopyState = {
    id: string;
    audio: number;
    stereo: boolean;
    status: MovieCopyStatus;
    /** How much of the film is copied, 0 to 100, while `copying` or `indexing`; undefined when it is not known. */
    percent?: number;
    /** True while a stream or a cast plays or waits for this copy, so it cannot be cancelled. */
    playing?: boolean;
};

/** At least one of the three. The values of `person` and `genre` all have to match. */
export type MovieSearchQuery = {
    q?: string;
    /** Names, each found among the cast, the directors and the creators. */
    person?: string[];
    genre?: string[];
};

/** The ids of the items that match the words and the filters, best match first. An episode is found by its series name too. */
export type MovieSearchResult = {
    ids: string[];
};

/** The document of an item in the search index. */
export type MovieSearchDoc = {
    id: string;
    title: string;
    /** The series of an episode, else empty. */
    series: string;
    year: string;
    overview: string;
    genres: string[];
    cast: string[];
    directors: string[];
    creators: string[];
    /** The collection name of a film, else empty. */
    collection: string;
};

/** Name of the Meilisearch index of the movies. */
export const MOVIE_SEARCH_INDEX = "vid_movies";

/** The audio track to play from now on, wherever the film is played. */
export type MovieAudioUpdate = {
    audio: number;
    /** A Chromecast that plays the film loads it again from the beginning instead of from where it is, for a copy that is not made yet and cannot be seeked. */
    fromStart?: boolean;
};

/** The copy of a film with an audio track to make ahead. `stereo` asks for the AAC stereo copy, for a browser that cannot play Dolby or surround sound. */
export type MovieCopyRequest = {
    audio: number;
    stereo: boolean;
};

/** The subtitle to show from now on when the film is played, null for none. */
export type MovieSubtitleUpdate = {
    subtitle: number | null;
};

/** The languages a user starts every film and episode with, until a choice is made on the item or its series. Null is the film's first track, and no subtitles. */
export type PlaybackDefaults = {
    audioLanguage: string | null;
    subtitleLanguage: string | null;
};

/** What the user can reset to the defaults: the choices made on single items and series. */
export type PlaybackChoiceKind = "audio" | "subtitle";
export type PlaybackChoiceParams = { kind: PlaybackChoiceKind };

/** The languages offered as a default, as three-letter codes. */
export const PLAYBACK_LANGUAGES = ["eng", "swe", "fin"];

/**
 * The query of the movie stream route: the signature, the audio track to play when it is not the first, and `stereo` for a device
 * that cannot play surround sound, which gets the track as stereo.
 */
export type MovieStreamQuery = HomeVideoStreamQuery & {
    audio?: number;
    stereo?: boolean;
};
