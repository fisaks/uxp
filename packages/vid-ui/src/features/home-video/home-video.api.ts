import { HomeVideoBookmarkAdd, HomeVideoClip, HomeVideoClipUpdate, HomeVideoPosterRequest, HomeVideoLabels, HomeVideoSearchResult } from "@vid/common";
import { apiUrl } from "../../api/home-video-urls";
import type { AppDispatch } from "../../app/store";
import { vidApi } from "../../app/vidApi";
import { compareClips } from "./clipFormat";
import { saveFailed } from "./saveErrorSlice";

/** When a bookmark call is done the clip in the list is replaced with the clip it returns; when it fails the user is told. */
const bookmarksChanged =
    (failure: string) =>
    async ({ id }: { id: string }, { dispatch, queryFulfilled }: { dispatch: AppDispatch; queryFulfilled: Promise<{ data: HomeVideoClip }> }) => {
        try {
            const { data } = await queryFulfilled;
            dispatch(
                homeVideoApi.util.updateQueryData("getClips", undefined, (clips) => {
                    const index = clips.findIndex((c) => c.id === id);
                    if (index >= 0) clips[index] = data;
                })
            );
        } catch {
            dispatch(saveFailed(failure));
        }
    };

export const homeVideoApi = vidApi.injectEndpoints({
    endpoints: (builder) => ({
        /** The clips in the order of the timeline. */
        getClips: builder.query<HomeVideoClip[], void>({
            query: () => ({ url: apiUrl("home-videos/clips") }),
            transformResponse: (all: HomeVideoClip[]) => [...all].sort(compareClips),
            providesTags: ["Clips"],
        }),
        getLabels: builder.query<HomeVideoLabels, void>({
            query: () => ({ url: apiUrl("home-videos/labels") }),
            providesTags: ["Labels"],
        }),
        /** The ids of the clips that match the words, best match first. */
        searchClips: builder.query<string[], string>({
            query: (q) => ({ url: apiUrl("home-videos/search"), params: { q } }),
            transformResponse: (result: HomeVideoSearchResult) => result.ids,
        }),
        /** Shows the change at once and saves it; the clip goes back to what it was if saving fails. */
        updateClip: builder.mutation<HomeVideoClip, { id: string; update: HomeVideoClipUpdate }>({
            query: ({ id, update }) => ({ url: apiUrl(`home-videos/clips/${id}`), method: "PATCH", data: update }),
            invalidatesTags: ["Labels"],
            onQueryStarted: async ({ id, update }, { dispatch, queryFulfilled }) => {
                const replace = (clip: HomeVideoClip | HomeVideoClipUpdate) =>
                    dispatch(
                        homeVideoApi.util.updateQueryData("getClips", undefined, (clips) => {
                            const index = clips.findIndex((c) => c.id === id);
                            if (index >= 0) clips[index] = { ...clips[index], ...clip } as HomeVideoClip;
                        })
                    );
                const optimistic = replace(update);
                try {
                    replace((await queryFulfilled).data);
                } catch {
                    optimistic.undo();
                    dispatch(saveFailed("The change could not be saved."));
                }
            },
        }),
        /** Takes a new poster frame, at the second given or at a random place. The clip in the list gets the place, which changes the address of the poster. */
        setPoster: builder.mutation<HomeVideoClip, { id: string; request: HomeVideoPosterRequest }>({
            query: ({ id, request }) => ({ url: apiUrl(`home-videos/clips/${id}/poster`), method: "PUT", data: request }),
            onQueryStarted: async ({ id }, { dispatch, queryFulfilled }) => {
                try {
                    const { data } = await queryFulfilled;
                    dispatch(
                        homeVideoApi.util.updateQueryData("getClips", undefined, (clips) => {
                            const index = clips.findIndex((c) => c.id === id);
                            if (index >= 0) clips[index] = data;
                        })
                    );
                } catch {
                    dispatch(saveFailed("The poster could not be changed."));
                }
            },
        }),
        /** Adds a bookmark; the clip in the list gets the new list of bookmarks. */
        addBookmark: builder.mutation<HomeVideoClip, { id: string; bookmark: HomeVideoBookmarkAdd }>({
            query: ({ id, bookmark }) => ({ url: apiUrl(`home-videos/clips/${id}/bookmarks`), method: "POST", data: bookmark }),
            onQueryStarted: bookmarksChanged("The bookmark could not be added."),
        }),
        renameBookmark: builder.mutation<HomeVideoClip, { id: string; bookmarkId: string; name: string }>({
            query: ({ id, bookmarkId, name }) => ({ url: apiUrl(`home-videos/clips/${id}/bookmarks/${bookmarkId}`), method: "PATCH", data: { name } }),
            onQueryStarted: bookmarksChanged("The bookmark could not be renamed."),
        }),
        deleteBookmark: builder.mutation<HomeVideoClip, { id: string; bookmarkId: string }>({
            query: ({ id, bookmarkId }) => ({ url: apiUrl(`home-videos/clips/${id}/bookmarks/${bookmarkId}`), method: "DELETE" }),
            onQueryStarted: bookmarksChanged("The bookmark could not be deleted."),
        }),
        /** Deletes an uploaded clip: the server moves its file to the trash. */
        deleteClip: builder.mutation<void, string>({
            query: (id) => ({ url: apiUrl(`home-videos/clips/${id}`), method: "DELETE" }),
            invalidatesTags: ["Clips", "Labels"],
        }),
    }),
    overrideExisting: false,
});

export const {
    useAddBookmarkMutation,
    useDeleteBookmarkMutation,
    useRenameBookmarkMutation,
    useDeleteClipMutation, useGetClipsQuery, useGetLabelsQuery, useSearchClipsQuery, useSetPosterMutation, useUpdateClipMutation } = homeVideoApi;
