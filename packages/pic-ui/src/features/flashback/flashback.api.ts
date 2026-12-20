import { AddFlashbackPhotosRequest, AddFlashbackPhotosResult } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const flashbackApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        addFlashbackPhotos: builder.mutation<AddFlashbackPhotosResult, AddFlashbackPhotosRequest>({
            query: (data) => ({ url: apiUrl("flashback/workbench/photos"), method: "POST", data }),
            invalidatesTags: ["Flashback"],
        }),
        removeFlashbackPhoto: builder.mutation<void, number>({
            query: (photoId) => ({ url: apiUrl(`flashback/workbench/photos/${photoId}`), method: "DELETE" }),
            invalidatesTags: ["Flashback"],
        }),
    }),
    overrideExisting: false,
});

export const { useAddFlashbackPhotosMutation, useRemoveFlashbackPhotoMutation } = flashbackApi;
