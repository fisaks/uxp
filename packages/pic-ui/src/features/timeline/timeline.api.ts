import { AddTagRequest, GuessedPhoto, PhotoInfo, PhotoTag, TagCount, SetCaptionRequest, SetFavoriteRequest, SetPhotoDateRequest, TimelineDay, TimelinePhoto } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const timelineApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        getTimelineDays: builder.query<TimelineDay[], void>({ query: () => ({ url: apiUrl("timeline/days") }), providesTags: ["Timeline"] }),
        getTimelineDay: builder.query<TimelinePhoto[], string>({ query: (date) => ({ url: apiUrl(`timeline/days/${date}`) }), providesTags: ["Timeline"] }),
        getGuessedPhotos: builder.query<GuessedPhoto[], void>({ query: () => ({ url: apiUrl("timeline/guessed") }), providesTags: ["Guessed"] }),
        setPhotoDate: builder.mutation<void, SetPhotoDateRequest>({
            query: (data) => ({ url: apiUrl("timeline/date"), method: "POST", data }),
            invalidatesTags: ["Timeline", "Guessed"],
        }),
        getPhotoInfo: builder.query<PhotoInfo, number>({ query: (id) => ({ url: apiUrl(`photos/${id}/info`) }), providesTags: (_r, _e, id) => [{ type: "PhotoInfo", id }] }),
        getFavorites: builder.query<TimelinePhoto[], void>({ query: () => ({ url: apiUrl("favorites") }), providesTags: ["Favorites"] }),
        setFavorite: builder.mutation<void, { id: number } & SetFavoriteRequest>({
            query: ({ id, favorite }) => ({ url: apiUrl(`photos/${id}/favorite`), method: "PUT", data: { favorite } }),
            invalidatesTags: (_r, _e, { id }) => [{ type: "PhotoInfo", id }, "Favorites"],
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
        removeTag: builder.mutation<void, { id: number; tagId: number }>({
            query: ({ id, tagId }) => ({ url: apiUrl(`photos/${id}/tags/${tagId}`), method: "DELETE" }),
            invalidatesTags: (_r, _e, { id }) => [{ type: "PhotoInfo", id }, "Tags"],
        }),
        setCaption: builder.mutation<void, { id: number } & SetCaptionRequest>({
            query: ({ id, caption }) => ({ url: apiUrl(`photos/${id}/caption`), method: "PUT", data: { caption } }),
            invalidatesTags: (_r, _e, { id }) => [{ type: "PhotoInfo", id }],
        }),
    }),
    overrideExisting: false,
});

export const { useGetTimelineDaysQuery, useGetTimelineDayQuery, useGetPhotoInfoQuery, useGetGuessedPhotosQuery, useSetPhotoDateMutation, useGetFavoritesQuery, useSetFavoriteMutation, useSetCaptionMutation, useGetTagsQuery, useGetTaggedPhotosQuery, useAddTagMutation, useRemoveTagMutation } = timelineApi;
