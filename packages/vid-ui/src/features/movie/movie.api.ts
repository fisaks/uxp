import {
    MovieAudioUpdate,
    MovieCategory,
    MovieCopyRequest,
    MovieCopyState,
    MovieItem,
    MovieMatchCandidate,
    MovieSearchQuery,
    MovieSearchResult,
    MovieSubtitleUpdate,
    MovieTmdbKind,
    PlaybackChoiceKind,
    PlaybackDefaults,
} from "@vid/common";
import { apiUrl } from "../../api/home-video-urls";
import { vidApi } from "../../app/vidApi";
import { compareMovies } from "./movieFormat";
import { posterBumped } from "./movieUrls";

export const movieApi = vidApi.injectEndpoints({
    endpoints: (builder) => ({
        /** The items of a category, by title. Without a category, the items of all of them. */
        getMovieItems: builder.query<MovieItem[], MovieCategory | undefined>({
            query: (category) => ({ url: apiUrl("movies/items"), params: { category } }),
            transformResponse: (all: MovieItem[]) => [...all].sort(compareMovies),
            providesTags: ["Movies"],
        }),
        /** One item by id, for an edition of a film: the list has only the default edition of each film. */
        getMovieItem: builder.query<MovieItem, string>({
            query: (id) => ({ url: apiUrl(`movies/items/${id}`) }),
            providesTags: ["Movies"],
        }),
        /** The languages the logged in user starts every film and episode with. */
        getPlaybackDefaults: builder.query<PlaybackDefaults, void>({
            query: () => ({ url: apiUrl("movies/playback-defaults") }),
            providesTags: ["PlaybackDefaults"],
        }),
        /** Sets them. The films and episodes show the new tracks at the next load, so the items are fetched again. */
        setPlaybackDefaults: builder.mutation<PlaybackDefaults, PlaybackDefaults>({
            query: (data) => ({ url: apiUrl("movies/playback-defaults"), method: "PUT", data }),
            invalidatesTags: ["PlaybackDefaults", "Movies"],
        }),
        /** Forgets the audio or subtitle chosen on single items and series. */
        clearPlaybackChoices: builder.mutation<void, PlaybackChoiceKind>({
            query: (kind) => ({ url: apiUrl(`movies/playback-choices/${kind}`), method: "DELETE" }),
            invalidatesTags: ["Movies"],
        }),
        /** Deletes an edition of a film: its file goes to the trash for 30 days. */
        deleteMovieEdition: builder.mutation<void, string>({
            query: (id) => ({ url: apiUrl(`movies/items/${id}`), method: "DELETE" }),
            invalidatesTags: ["Movies"],
        }),
        /** Starts a scan of the media folders. The status tells when it is done. */
        scanLibrary: builder.mutation<void, void>({
            query: () => ({ url: apiUrl("library/scan"), method: "POST" }),
        }),
        /** The ids of the items that match the words and the filters, best first. A filter with several values is sent as a repeated parameter. */
        searchMovies: builder.query<string[], MovieSearchQuery>({
            query: ({ q, person = [], genre = [] }) => {
                const params = new URLSearchParams();
                if (q) params.append("q", q);
                person.forEach((name) => params.append("person", name));
                genre.forEach((name) => params.append("genre", name));
                return { url: `${apiUrl("movies/search")}?${params.toString()}` };
            },
            transformResponse: (result: MovieSearchResult) => result.ids,
        }),
        /** The TMDB entries for the words, for picking the right one for an item. */
        searchMovieMatches: builder.query<MovieMatchCandidate[], { id: string; q: string }>({
            query: ({ id, q }) => ({ url: apiUrl(`movies/items/${id}/tmdb-search`), params: { q } }),
        }),
        /** Sets the TMDB entry of an item, or none with null. With the entry it already has, it fetches the data and the poster again. */
        setMovieMatch: builder.mutation<MovieItem, { id: string; tmdbId: number | null; kind?: MovieTmdbKind }>({
            query: ({ id, tmdbId, kind }) => ({ url: apiUrl(`movies/items/${id}/match`), method: "PUT", data: { tmdbId, kind } }),
            invalidatesTags: ["Movies"],
            onQueryStarted: async ({ id }, { queryFulfilled }) => {
                try {
                    await queryFulfilled;
                    posterBumped(id);
                } catch {
                    // The page shows the error of the mutation.
                }
            },
        }),
        /** Starts making the copy of a film with an audio track, `stereo` for a device that cannot play surround sound or Dolby. Returns at once. */
        requestMovieCopy: builder.mutation<MovieCopyState, { id: string } & MovieCopyRequest>({
            query: ({ id, audio, stereo }) => ({ url: apiUrl(`movies/items/${id}/copies`), method: "POST", data: { audio, stereo } }),
        }),
        /** Stops the copy that is queued or being made. A copy that somebody plays or casts is not stopped: the request fails with CONFLICT. */
        cancelMovieCopy: builder.mutation<MovieCopyState, { id: string } & MovieCopyRequest>({
            query: ({ id, audio, stereo }) => ({ url: apiUrl(`movies/items/${id}/copies/cancel`), method: "POST", data: { audio, stereo } }),
        }),
        /** Sets the audio track of a film. The BFF has a Chromecast that plays the film load it again with the track. */
        setMovieAudio: builder.mutation<MovieItem, { id: string } & MovieAudioUpdate>({
            query: ({ id, audio, fromStart }) => ({ url: apiUrl(`movies/items/${id}/audio`), method: "PUT", data: { audio, fromStart } }),
            invalidatesTags: ["Movies"],
        }),
        /** Sets the subtitle that shows when the film is played, null for none. */
        setMovieSubtitle: builder.mutation<MovieItem, { id: string } & MovieSubtitleUpdate>({
            query: ({ id, subtitle }) => ({ url: apiUrl(`movies/items/${id}/subtitle`), method: "PUT", data: { subtitle } }),
            invalidatesTags: ["Movies"],
        }),
    }),
    overrideExisting: false,
});

export const {
    useScanLibraryMutation,
    useGetMovieItemsQuery,
    useGetMovieItemQuery,
    useDeleteMovieEditionMutation,
    useSearchMoviesQuery,
    useSearchMovieMatchesQuery,
    useSetMovieMatchMutation,
    useRequestMovieCopyMutation,
    useCancelMovieCopyMutation,
    useSetMovieAudioMutation,
    useSetMovieSubtitleMutation,
    useGetPlaybackDefaultsQuery,
    useSetPlaybackDefaultsMutation,
    useClearPlaybackChoicesMutation,
} = movieApi;
