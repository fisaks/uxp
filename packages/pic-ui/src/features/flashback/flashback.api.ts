import {
    AddFlashbackCardsRequest,
    AddFlashbackCardsResult,
    AddFlashbackChapterCardsRequest,
    FlashbackCard,
    FlashbackCardSuggestionRequest,
    AddFlashbackPhotosRequest,
    AddFlashbackPhotosResult,
    FlashbackDetail,
    FlashbackFramingRequest,
    FlashbackPhotoCaption,
    FlashbackMusicSource,
    FlashbackMusicTrack,
    FlashbackRenderMode,
    FlashbackRenderState,
    FlashbackSettingsRequest,
    FlashbackSong,
    FlashbackSongQuery,
    FlashbackSummary,
} from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";
import { missingSongsKnown, songKey } from "./flashbackSlice";

const WORKBENCH = "flashback/workbench";

export const flashbackApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        getWorkbench: builder.query<FlashbackDetail, void>({
            query: () => ({ url: apiUrl(WORKBENCH) }),
            // Turning, red eye, Adjust and the Trash change the photos the project shows: they invalidate "Timeline", as for the other photo lists.
            providesTags: ["Flashback", "Timeline"],
        }),
        /** Asks the music sources whether the songs still exist; the ones they do not have are kept in the store (`missingSongs`). Plain GETs never call the sources. */
        checkWorkbenchMusic: builder.query<FlashbackDetail, void>({
            query: () => ({ url: apiUrl(WORKBENCH), params: { checkMusic: true } }),
            async onQueryStarted(_, { dispatch, queryFulfilled }) {
                try {
                    const { data } = await queryFulfilled;
                    dispatch(missingSongsKnown(data.songs.filter((s) => s.missing).map(songKey)));
                } catch {
                    // The page works without the check.
                }
            },
        }),
        addFlashbackPhotos: builder.mutation<AddFlashbackPhotosResult, AddFlashbackPhotosRequest>({
            query: (data) => ({ url: apiUrl(`${WORKBENCH}/photos`), method: "POST", data }),
            invalidatesTags: ["Flashback"],
        }),
        removeFlashbackPhoto: builder.mutation<void, number>({
            query: (photoId) => ({ url: apiUrl(`${WORKBENCH}/photos/${photoId}`), method: "DELETE" }),
            invalidatesTags: ["Flashback"],
        }),
        /** Several photos out in one request (a selection). */
        removeFlashbackPhotos: builder.mutation<void, number[]>({
            query: (photoIds) => ({ url: apiUrl(`${WORKBENCH}/photos/remove`), method: "POST", data: { photoIds } }),
            invalidatesTags: ["Flashback"],
        }),
        setFlashbackFraming: builder.mutation<void, { photoId: number } & FlashbackFramingRequest>({
            query: ({ photoId, ...data }) => ({ url: apiUrl(`${WORKBENCH}/photos/${photoId}/framing`), method: "PUT", data }),
            invalidatesTags: ["Flashback"],
        }),
        /** An empty text takes the text over the photo away. */
        setFlashbackCaption: builder.mutation<void, FlashbackPhotoCaption>({
            query: ({ photoId, text, position }) => ({ url: apiUrl(`${WORKBENCH}/photos/${photoId}/caption`), method: "PUT", data: { text, position } }),
            invalidatesTags: ["Flashback"],
        }),
        /** The new order shows at once; the server answer replaces it. */
        orderFlashbackPhotos: builder.mutation<FlashbackDetail, number[]>({
            query: (photoIds) => ({ url: apiUrl(`${WORKBENCH}/photos/order`), method: "PUT", data: { photoIds } }),
            async onQueryStarted(photoIds, { dispatch, queryFulfilled }) {
                const patch = dispatch(
                    flashbackApi.util.updateQueryData("getWorkbench", undefined, (draft) => {
                        const byId = new Map(draft.photos.map((p) => [p.id, p]));
                        draft.photos = photoIds.flatMap((id) => byId.get(id) ?? []);
                    })
                );
                queryFulfilled.catch(patch.undo);
            },
            invalidatesTags: ["Flashback"],
        }),
        /** The order of all items, cards included. It shows at once; the server answer replaces it. */
        orderFlashbackItems: builder.mutation<void, number[]>({
            query: (itemIds) => ({ url: apiUrl(`${WORKBENCH}/items/order`), method: "PUT", data: { itemIds } }),
            async onQueryStarted(itemIds, { dispatch, queryFulfilled }) {
                const patch = dispatch(
                    flashbackApi.util.updateQueryData("getWorkbench", undefined, (draft) => {
                        const byId = new Map(draft.items.map((i) => [i.id, i]));
                        draft.items = itemIds.flatMap((id) => byId.get(id) ?? []);
                        const photoOf = new Map(draft.photos.map((p) => [p.id, p]));
                        draft.photos = draft.items.flatMap((i) => (i.kind === "photo" ? (photoOf.get(i.photoId) ?? []) : []));
                    })
                );
                queryFulfilled.catch(patch.undo);
            },
            invalidatesTags: ["Flashback"],
        }),
        addFlashbackCards: builder.mutation<AddFlashbackCardsResult, AddFlashbackCardsRequest>({
            query: (data) => ({ url: apiUrl(`${WORKBENCH}/cards`), method: "POST", data }),
            invalidatesTags: ["Flashback"],
        }),
        /** Chapter cards from the dates and album names (only gaps are filled). The answer lists the cards made. */
        addFlashbackChapterCards: builder.mutation<AddFlashbackCardsResult, AddFlashbackChapterCardsRequest>({
            query: (data) => ({ url: apiUrl(`${WORKBENCH}/chapter-cards`), method: "POST", data }),
            invalidatesTags: ["Flashback"],
        }),
        /** The text a card in front of some photos would get (a POST, but it changes nothing). */
        suggestFlashbackCard: builder.mutation<FlashbackCard, FlashbackCardSuggestionRequest>({
            query: (data) => ({ url: apiUrl(`${WORKBENCH}/card-suggestion`), method: "POST", data }),
        }),
        updateFlashbackCard: builder.mutation<void, { itemId: number; card: FlashbackCard }>({
            query: ({ itemId, card }) => ({ url: apiUrl(`${WORKBENCH}/cards/${itemId}`), method: "PUT", data: card }),
            invalidatesTags: ["Flashback"],
        }),
        removeFlashbackCards: builder.mutation<void, number[]>({
            query: (itemIds) => ({ url: apiUrl(`${WORKBENCH}/cards/remove`), method: "POST", data: { itemIds } }),
            invalidatesTags: ["Flashback"],
        }),
        updateFlashbackSettings: builder.mutation<FlashbackDetail, FlashbackSettingsRequest>({
            query: (data) => ({ url: apiUrl(`${WORKBENCH}/settings`), method: "PUT", data }),
            invalidatesTags: ["Flashback"],
        }),
        addFlashbackSong: builder.mutation<FlashbackDetail, FlashbackSong>({
            query: (data) => ({ url: apiUrl(`${WORKBENCH}/songs`), method: "POST", data }),
            invalidatesTags: ["Flashback"],
        }),
        removeFlashbackSong: builder.mutation<void, FlashbackSongQuery>({
            query: (params) => ({ url: apiUrl(`${WORKBENCH}/songs`), method: "DELETE", params }),
            invalidatesTags: ["Flashback"],
        }),
        orderFlashbackSongs: builder.mutation<FlashbackDetail, FlashbackSongQuery[]>({
            query: (songs) => ({ url: apiUrl(`${WORKBENCH}/songs/order`), method: "PUT", data: { songs } }),
            async onQueryStarted(songs, { dispatch, queryFulfilled }) {
                const patch = dispatch(
                    flashbackApi.util.updateQueryData("getWorkbench", undefined, (draft) => {
                        const key = (s: FlashbackSongQuery) => `${s.source}:${s.id}`;
                        const byKey = new Map(draft.songs.map((s) => [key(s), s]));
                        draft.songs = songs.flatMap((s) => byKey.get(key(s)) ?? []);
                    })
                );
                queryFulfilled.catch(patch.undo);
            },
            invalidatesTags: ["Flashback"],
        }),
        renameFlashback: builder.mutation<FlashbackDetail, { id: number; name: string }>({
            query: ({ id, name }) => ({ url: apiUrl(`flashbacks/${id}/name`), method: "PUT", data: { name } }),
            invalidatesTags: ["Flashback"],
        }),
        clearFlashback: builder.mutation<FlashbackDetail, void>({
            query: () => ({ url: apiUrl(`${WORKBENCH}/clear`), method: "POST" }),
            invalidatesTags: ["Flashback"],
        }),
        createFlashback: builder.mutation<FlashbackDetail, string | void>({
            // Always an object: the route's schema rejects a request without a body.
            query: (name) => ({ url: apiUrl("flashbacks"), method: "POST", data: name ? { name } : {} }),
            invalidatesTags: ["Flashback"],
        }),
        getFlashback: builder.query<FlashbackDetail, number>({
            query: (id) => ({ url: apiUrl(`flashbacks/${id}`) }),
            providesTags: ["Flashback", "Timeline"],
        }),
        /** Puts the project back to what the last preview was made from. */
        restoreFlashbackPreview: builder.mutation<FlashbackDetail, void>({
            query: () => ({ url: apiUrl(`${WORKBENCH}/restore-preview`), method: "POST" }),
            invalidatesTags: ["Flashback"],
        }),
        /** Stops a waiting or running render; the new state also comes on the WebSocket. */
        cancelRender: builder.mutation<FlashbackRenderState, { id: number; mode: FlashbackRenderMode }>({
            query: ({ id, mode }) => ({
                url: apiUrl(`flashbacks/${id}/${mode === "draft" ? "preview" : "render"}/cancel`),
                method: "POST",
            }),
        }),
        getFlashbacks: builder.query<FlashbackSummary[], void>({
            query: () => ({ url: apiUrl("flashbacks") }),
            providesTags: ["Flashback", "Timeline"], // the covers
        }),
        openFlashback: builder.mutation<FlashbackDetail, number>({
            query: (id) => ({ url: apiUrl(`flashbacks/${id}/open`), method: "POST" }),
            invalidatesTags: ["Flashback"],
        }),
        duplicateFlashback: builder.mutation<FlashbackDetail, number>({
            query: (id) => ({ url: apiUrl(`flashbacks/${id}/duplicate`), method: "POST" }),
            invalidatesTags: ["Flashback"],
        }),
        deleteFlashback: builder.mutation<void, number>({
            query: (id) => ({ url: apiUrl(`flashbacks/${id}`), method: "DELETE" }),
            invalidatesTags: ["Flashback"],
        }),
        renderWorkbench: builder.mutation<FlashbackRenderState, "full" | "draft">({
            query: (mode) => ({ url: apiUrl(`${WORKBENCH}/${mode === "full" ? "render" : "preview"}`), method: "POST" }),
        }),
        getMusicSources: builder.query<FlashbackMusicSource[], void>({
            query: () => ({ url: apiUrl("flashback/music/sources") }),
        }),
        searchMusic: builder.query<FlashbackMusicTrack[], { source: string; q: string }>({
            query: (params) => ({ url: apiUrl("flashback/music/search"), params }),
        }),
    }),
    overrideExisting: false,
});

export const {
    useRestoreFlashbackPreviewMutation,
    useCancelRenderMutation,
    useGetFlashbackQuery,
    useGetWorkbenchQuery,
    useLazyCheckWorkbenchMusicQuery,
    useAddFlashbackPhotosMutation,
    useRemoveFlashbackPhotoMutation,
    useRemoveFlashbackPhotosMutation,
    useOrderFlashbackPhotosMutation,
    useSetFlashbackFramingMutation,
    useSetFlashbackCaptionMutation,
    useOrderFlashbackItemsMutation,
    useAddFlashbackCardsMutation,
    useAddFlashbackChapterCardsMutation,
    useRemoveFlashbackCardsMutation,
    useSuggestFlashbackCardMutation,
    useUpdateFlashbackCardMutation,
    useUpdateFlashbackSettingsMutation,
    useAddFlashbackSongMutation,
    useRemoveFlashbackSongMutation,
    useOrderFlashbackSongsMutation,
    useRenameFlashbackMutation,
    useClearFlashbackMutation,
    useCreateFlashbackMutation,
    useGetFlashbacksQuery,
    useLazyGetFlashbacksQuery,
    useOpenFlashbackMutation,
    useDeleteFlashbackMutation,
    useDuplicateFlashbackMutation,
    useRenderWorkbenchMutation,
    useGetMusicSourcesQuery,
    useSearchMusicQuery,
} = flashbackApi;
