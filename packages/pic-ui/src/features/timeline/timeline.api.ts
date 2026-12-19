import {
    AddAlbumPhotosRequest,
    AddTagRequest,
    AddTagToPhotosRequest,
    AlbumDetail,
    AlbumNameRequest,
    AlbumSummary,
    SetAlbumCoverRequest,
    GuessedPhoto,
    PhotoInfo,
    PhotoTag,
    TagCount,
    SetCaptionRequest,
    MergeTagRequest,
    RenameTagRequest,
    SetFavoriteRequest,
    SetFavoritesRequest,
    UntagPhotosRequest,
    PhotoIdsRequest,
    AdjustResult,
    AdjustSettings,
    RedEyeRequest,
    RotatePhotosRequest,
    SetPhotoDateRequest,
    TrashContent,
    TrashImpact,
    TimelineDay,
    TimelinePhoto,
} from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const timelineApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        getTimelineDays: builder.query<TimelineDay[], void>({
            query: () => ({ url: apiUrl("timeline/days") }),
            providesTags: ["Timeline"],
        }),
        getTimelineDay: builder.query<TimelinePhoto[], string>({
            query: (date) => ({ url: apiUrl(`timeline/days/${date}`) }),
            providesTags: ["Timeline"],
        }),
        getGuessedPhotos: builder.query<GuessedPhoto[], void>({
            query: () => ({ url: apiUrl("timeline/guessed") }),
            providesTags: ["Guessed"],
        }),
        setPhotoDate: builder.mutation<void, SetPhotoDateRequest>({
            query: (data) => ({ url: apiUrl("timeline/date"), method: "POST", data }),
            invalidatesTags: ["Timeline", "Guessed"],
        }),
        getPhotoInfo: builder.query<PhotoInfo, number>({
            query: (id) => ({ url: apiUrl(`photos/${id}/info`) }),
            providesTags: (_r, _e, id) => [{ type: "PhotoInfo", id }],
        }),
        getFavorites: builder.query<TimelinePhoto[], void>({ query: () => ({ url: apiUrl("favorites") }), providesTags: ["Favorites"] }),
        setFavorite: builder.mutation<void, { id: number } & SetFavoriteRequest>({
            query: ({ id, favorite }) => ({ url: apiUrl(`photos/${id}/favorite`), method: "PUT", data: { favorite } }),
            invalidatesTags: (_r, _e, { id }) => [{ type: "PhotoInfo", id }, "Favorites"],
        }),
        setFavorites: builder.mutation<void, SetFavoritesRequest>({
            query: (data) => ({ url: apiUrl("favorites"), method: "PUT", data }),
            invalidatesTags: ["PhotoInfo", "Favorites"],
        }),
        getTags: builder.query<TagCount[], void>({ query: () => ({ url: apiUrl("tags") }), providesTags: ["Tags"] }),
        getTaggedPhotos: builder.query<{ tag: PhotoTag; photos: TimelinePhoto[] }, number>({
            query: (id) => ({ url: apiUrl(`tags/${id}/photos`) }),
            providesTags: ["Tags"],
        }),
        addTag: builder.mutation<PhotoTag, { id: number } & AddTagRequest>({
            query: ({ id, name }) => ({ url: apiUrl(`photos/${id}/tags`), method: "POST", data: { name } }),
            invalidatesTags: (_r, _e, { id }) => [{ type: "PhotoInfo", id }, "Tags"],
        }),
        addTagToPhotos: builder.mutation<PhotoTag[], AddTagToPhotosRequest>({
            query: (data) => ({ url: apiUrl("photos/tags"), method: "POST", data }),
            invalidatesTags: ["PhotoInfo", "Tags"],
        }),
        removeTag: builder.mutation<void, { id: number; tagId: number }>({
            query: ({ id, tagId }) => ({ url: apiUrl(`photos/${id}/tags/${tagId}`), method: "DELETE" }),
            invalidatesTags: (_r, _e, { id }) => [{ type: "PhotoInfo", id }, "Tags"],
        }),
        untagPhotos: builder.mutation<void, { tagId: number } & UntagPhotosRequest>({
            query: ({ tagId, photoIds }) => ({ url: apiUrl(`tags/${tagId}/untag`), method: "POST", data: { photoIds } }),
            invalidatesTags: ["PhotoInfo", "Tags"],
        }),
        renameTag: builder.mutation<void, { id: number } & RenameTagRequest>({
            query: ({ id, name }) => ({ url: apiUrl(`tags/${id}`), method: "PUT", data: { name } }),
            invalidatesTags: ["Tags", "PhotoInfo"],
        }),
        deleteTag: builder.mutation<void, number>({
            query: (id) => ({ url: apiUrl(`tags/${id}`), method: "DELETE" }),
            invalidatesTags: ["Tags", "PhotoInfo"],
        }),
        mergeTag: builder.mutation<void, { id: number } & MergeTagRequest>({
            query: ({ id, targetId }) => ({ url: apiUrl(`tags/${id}/merge`), method: "POST", data: { targetId } }),
            invalidatesTags: ["Tags", "PhotoInfo"],
        }),
        getAlbums: builder.query<AlbumSummary[], void>({ query: () => ({ url: apiUrl("albums") }), providesTags: ["Albums"] }),
        getAlbumNames: builder.query<PhotoTag[], void>({ query: () => ({ url: apiUrl("albums/names") }), providesTags: ["Albums"] }),
        getAlbum: builder.query<AlbumDetail, number>({ query: (id) => ({ url: apiUrl(`albums/${id}`) }), providesTags: ["Albums"] }),
        createAlbum: builder.mutation<AlbumSummary, AlbumNameRequest>({
            query: (data) => ({ url: apiUrl("albums"), method: "POST", data }),
            invalidatesTags: ["Albums"],
        }),
        renameAlbum: builder.mutation<void, { id: number } & AlbumNameRequest>({
            query: ({ id, name }) => ({ url: apiUrl(`albums/${id}`), method: "PUT", data: { name } }),
            invalidatesTags: ["Albums", "PhotoInfo"],
        }),
        deleteAlbum: builder.mutation<void, number>({
            query: (id) => ({ url: apiUrl(`albums/${id}`), method: "DELETE" }),
            invalidatesTags: ["Albums", "PhotoInfo"],
        }),
        addAlbumPhotos: builder.mutation<void, { id: number } & AddAlbumPhotosRequest>({
            query: ({ id, photoIds }) => ({ url: apiUrl(`albums/${id}/photos`), method: "POST", data: { photoIds } }),
            invalidatesTags: ["Albums", "PhotoInfo"],
        }),
        removeAlbumPhoto: builder.mutation<void, { id: number; photoId: number }>({
            query: ({ id, photoId }) => ({ url: apiUrl(`albums/${id}/photos/${photoId}`), method: "DELETE" }),
            invalidatesTags: ["Albums", "PhotoInfo"],
        }),
        setAlbumCover: builder.mutation<void, { id: number } & SetAlbumCoverRequest>({
            query: ({ id, photoId }) => ({ url: apiUrl(`albums/${id}/cover`), method: "PUT", data: { photoId } }),
            invalidatesTags: ["Albums"],
        }),
        searchPhotos: builder.query<TimelinePhoto[], string>({
            query: (q) => ({ url: apiUrl("photos/search"), params: { q } }),
            providesTags: ["Timeline", "Tags", "Albums", "PhotoInfo"],
        }),
        getTrash: builder.query<TrashContent, void>({ query: () => ({ url: apiUrl("trash") }), providesTags: ["Trash"] }),
        trashPhotos: builder.mutation<void, PhotoIdsRequest>({
            query: (data) => ({ url: apiUrl("photos/trash"), method: "POST", data }),
            invalidatesTags: ["Timeline", "Guessed", "Favorites", "Tags", "Albums", "PhotoInfo", "Trash"],
        }),
        // A mutation, not a query: the answer is wanted fresh each time and cached under nothing.
        getTrashImpact: builder.mutation<TrashImpact, PhotoIdsRequest>({
            query: (data) => ({ url: apiUrl("photos/trash-impact"), method: "POST", data }),
        }),
        rotatePhotos: builder.mutation<void, RotatePhotosRequest>({
            query: (data) => ({ url: apiUrl("photos/rotate"), method: "POST", data }),
            invalidatesTags: ["Timeline", "Guessed", "Favorites", "Tags", "Albums", "PhotoInfo"],
        }),
        addRedEye: builder.mutation<void, { id: number } & RedEyeRequest>({
            query: ({ id, ...data }) => ({ url: apiUrl(`photos/${id}/redeye`), method: "POST", data }),
            invalidatesTags: ["Timeline", "Guessed", "Favorites", "Tags", "Albums", "PhotoInfo"],
        }),
        // Undo of the last fix, or all of them.
        removeRedEye: builder.mutation<void, { id: number; all: boolean }>({
            query: ({ id, all }) => ({ url: apiUrl(`photos/${id}/redeye${all ? "" : "/last"}`), method: "DELETE" }),
            invalidatesTags: ["Timeline", "Guessed", "Favorites", "Tags", "Albums", "PhotoInfo"],
        }),
        // The brightness, contrast, warmth and sharpness of the photo; {} takes them away.
        setAdjust: builder.mutation<AdjustResult, { id: number; settings: AdjustSettings }>({
            query: ({ id, settings }) => ({ url: apiUrl(`photos/${id}/adjust`), method: "PUT", data: settings }),
            invalidatesTags: ["Timeline", "Guessed", "Favorites", "Tags", "Albums", "PhotoInfo"],
        }),
        // A mutation, not a query: the suggestion is wanted fresh each time and cached under nothing.
        suggestAdjust: builder.mutation<AdjustSettings, number>({
            query: (id) => ({ url: apiUrl(`photos/${id}/adjust/auto`) }),
        }),
        restorePhotos: builder.mutation<void, PhotoIdsRequest>({
            query: (data) => ({ url: apiUrl("trash/restore"), method: "POST", data }),
            invalidatesTags: ["Timeline", "Guessed", "Favorites", "Tags", "Albums", "PhotoInfo", "Trash"],
        }),
        purgePhotos: builder.mutation<void, PhotoIdsRequest>({
            query: (data) => ({ url: apiUrl("trash/purge"), method: "POST", data }),
            invalidatesTags: ["Trash"],
        }),
        setCaption: builder.mutation<void, { id: number } & SetCaptionRequest>({
            query: ({ id, caption }) => ({ url: apiUrl(`photos/${id}/caption`), method: "PUT", data: { caption } }),
            invalidatesTags: (_r, _e, { id }) => [{ type: "PhotoInfo", id }],
        }),
    }),
    overrideExisting: false,
});

export const {
    useGetTimelineDaysQuery,
    useGetTimelineDayQuery,
    useGetPhotoInfoQuery,
    useGetGuessedPhotosQuery,
    useSetPhotoDateMutation,
    useGetFavoritesQuery,
    useSetFavoriteMutation,
    useSetFavoritesMutation,
    useRenameTagMutation,
    useDeleteTagMutation,
    useMergeTagMutation,
    useSetCaptionMutation,
    useGetTagsQuery,
    useGetTaggedPhotosQuery,
    useLazyGetTaggedPhotosQuery,
    useLazyGetAlbumQuery,
    useAddTagMutation,
    useAddTagToPhotosMutation,
    useUntagPhotosMutation,
    useRemoveTagMutation,
    useGetAlbumsQuery,
    useGetAlbumNamesQuery,
    useGetAlbumQuery,
    useCreateAlbumMutation,
    useRenameAlbumMutation,
    useDeleteAlbumMutation,
    useAddAlbumPhotosMutation,
    useRemoveAlbumPhotoMutation,
    useSetAlbumCoverMutation,
    useSearchPhotosQuery,
    useGetTrashQuery,
    useTrashPhotosMutation,
    useGetTrashImpactMutation,
    useRestorePhotosMutation,
    useRotatePhotosMutation,
    useAddRedEyeMutation,
    useRemoveRedEyeMutation,
    useSetAdjustMutation,
    useSuggestAdjustMutation,
    usePurgePhotosMutation,
} = timelineApi;
