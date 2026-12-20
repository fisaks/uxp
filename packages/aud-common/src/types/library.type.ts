/** The music library as the UI sees it. Artists and albums are the folders of the music root: Artist/Album/tracks. */
export type LibraryArtist = {
    id: string;
    name: string;
    albumCount: number;
    /** Up to MAX_ARTIST_COVERS albums of the artist that have a cover, for the picture of the artist. */
    coverAlbumIds: string[];
    /** A picture of the artist from Spotify, which has no albums of the library to show. */
    coverUrl?: string;
};

export const MAX_ARTIST_COVERS = 4;

export type LibraryAlbum = {
    id: string;
    artistId: string;
    title: string;
    year?: number;
    trackCount: number;
    /** True when the album folder has a picture that can be used as cover. */
    hasCover: boolean;
    /** The cover of an album of Spotify, which the library has no folder picture for. */
    coverUrl?: string;
};

export type LibraryTrack = {
    id: string;
    albumId: string;
    artistId: string;
    title: string;
    /** The performer of the track, which differs from the artist folder on compilations. */
    artist: string;
    trackNo?: number;
    discNo?: number;
    durationSec?: number;
    /** How much louder than normal the track is played, in dB. Missing when it is 0. Music of the library only. */
    gainDb?: number;
};

export type LibraryStatus = {
    /** True while the music root is being scanned, so the lists may be incomplete. */
    scanning: boolean;
    /** When the library was last scanned. */
    scannedAt?: string;
    trackCount: number;
    /** False when search is not set up or not working, so the UI leaves the search box out. */
    searchAvailable: boolean;
};

export type LibraryArtistsResponse = {
    artists: LibraryArtist[];
    status: LibraryStatus;
};

export type LibraryAlbumsResponse = {
    artist: LibraryArtist;
    albums: LibraryAlbum[];
};

export type LibraryTracksResponse = {
    artist: LibraryArtist;
    album: LibraryAlbum;
    tracks: LibraryTrack[];
};

/** Which library a cover is in. */
export type Collection = "music" | "audiobooks";

/** The parameters of the path of the cover route: `/cover/:collection/:albumId`. */
export type CoverParams = {
    collection: Collection;
    albumId: string;
};

/** Where the listening to a book was left: the part and the place in it. */
export type BookProgress = {
    partId: string;
    positionSec: number;
};

/** A book that was started and not heard to its end, with how far the listening has come. */
export type ContinueBook = {
    album: LibraryAlbum;
    artist: LibraryArtist;
    progress: BookProgress;
    /** The time of the book before the place it was left at, and the time of the whole book. */
    listenedSec: number;
    totalSec: number;
};

/** How many books the Audiobooks tab offers to continue: the ones listened to last. */
export const MAX_CONTINUE_BOOKS = 3;

export type AudiobookAuthorsResponse = LibraryArtistsResponse & {
    /** The latest listened books first. */
    continueListening: ContinueBook[];
};

export type AudiobookPartsResponse = LibraryTracksResponse & {
    /** Where the household was in the book, missing when it has not been listened to or was listened to to its end. */
    progress?: BookProgress;
    /** Where the requesting user was in the book in the browser player, missing when there is none. */
    userProgress?: BookProgress;
};

/** The parameters of the path of the book routes: `/audiobooks/:albumId/stream-link` and `/audiobooks/stream/:albumId`. */
export type BookParams = {
    albumId: string;
};

/** The signature in the query of the book stream route. */
export type BookStreamQuery = {
    exp: number;
    sig: string;
};

/** Where a part of a book starts in the one stream of the book. */
export type BookStreamPart = {
    partId: string;
    startSec: number;
};

/** What a browser needs to play a book: the URL of the stream is `${streamPath}?${query}`, and the parts are the chapters of it. */
export type BookStreamLink = {
    streamPath: string;
    query: string;
    expiresAt: string;
    parts: BookStreamPart[];
    totalSec: number;
};

/** A music track as another service (PIC) sees it: only library tracks, and only those with a known length. */
export type ServiceTrack = {
    id: string;
    title: string;
    artist: string;
    albumTitle: string;
    durationSec: number;
    gainDb?: number;
};

/** The parameters of the path of the service track routes: `/service/tracks/:id`. */
export type ServiceTrackParams = {
    id: string;
};

/** The query of the service track search. */
export type ServiceTrackSearchQuery = {
    q: string;
    limit?: number;
};
