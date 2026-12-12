import { VidSystemStatus } from "@vid/common";
import { apiUrl } from "../../api/home-video-urls";
import { vidApi } from "../../app/vidApi";

export const systemApi = vidApi.injectEndpoints({
    endpoints: (builder) => ({
        getSystem: builder.query<VidSystemStatus, void>({ query: () => ({ url: apiUrl("system") }), providesTags: ["System"] }),
        /** Removes everything in the trash for good. Admin only. */
        emptyTrash: builder.mutation<void, void>({
            query: () => ({ url: apiUrl("system/trash"), method: "DELETE" }),
            invalidatesTags: ["System"],
        }),
        /** Removes the audio copies that are not made or played now. Admin only. */
        clearAudioCache: builder.mutation<void, void>({
            query: () => ({ url: apiUrl("system/audio-cache"), method: "DELETE" }),
            invalidatesTags: ["System"],
        }),
    }),
    overrideExisting: false,
});

export const { useGetSystemQuery, useEmptyTrashMutation, useClearAudioCacheMutation } = systemApi;

/** How often the page and the tile ask again: the numbers change slowly. */
export const SYSTEM_POLL_MS = 60_000;
