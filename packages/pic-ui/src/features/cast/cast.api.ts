import { TimelinePhoto } from "@pic/common";
import { CastDevices, CastSettingsRequest, CastSlideshowState, CastStartRequest } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";
import { castReceived } from "./castSlice";

export type CastAction = "play" | "pause" | "next" | "previous" | "restart" | "stop";

export const castApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        /** Asked each time the menu opens: devices come and go. */
        getCastDevices: builder.query<CastDevices, void>({
            query: () => ({ url: apiUrl("cast/devices") }),
        }),
        /** The photos of a running show in play order, asked when a page takes the show over. */
        getCastPhotos: builder.query<TimelinePhoto[], string>({
            query: (deviceId) => ({ url: apiUrl(`cast/slideshows/${encodeURIComponent(deviceId)}/photos`) }),
        }),
        startCast: builder.mutation<CastSlideshowState[], CastStartRequest>({
            query: (data) => ({ url: apiUrl("cast/slideshows"), method: "POST", data }),
            onQueryStarted: async (_arg, { dispatch, queryFulfilled }) => {
                // A failed command is reported by the caller (unwrap); here it must not become an unhandled rejection.
                try {
                    dispatch(castReceived((await queryFulfilled).data));
                } catch {
                    // Reported by the caller.
                }
            },
        }),
        castCommand: builder.mutation<CastSlideshowState[], { deviceId: string; action: CastAction }>({
            query: ({ deviceId, action }) => ({ url: apiUrl(`cast/slideshows/${encodeURIComponent(deviceId)}/${action}`), method: "POST" }),
            onQueryStarted: async (_arg, { dispatch, queryFulfilled }) => {
                // A failed command is reported by the caller (unwrap); here it must not become an unhandled rejection.
                try {
                    dispatch(castReceived((await queryFulfilled).data));
                } catch {
                    // Reported by the caller.
                }
            },
        }),
        castSettings: builder.mutation<CastSlideshowState[], CastSettingsRequest & { deviceId: string }>({
            query: ({ deviceId, ...data }) => ({ url: apiUrl(`cast/slideshows/${encodeURIComponent(deviceId)}/settings`), method: "PUT", data }),
            onQueryStarted: async (_arg, { dispatch, queryFulfilled }) => {
                // A failed command is reported by the caller (unwrap); here it must not become an unhandled rejection.
                try {
                    dispatch(castReceived((await queryFulfilled).data));
                } catch {
                    // Reported by the caller.
                }
            },
        }),
    }),
});

export const { useLazyGetCastPhotosQuery, useCastSettingsMutation, useLazyGetCastDevicesQuery, useStartCastMutation, useCastCommandMutation } = castApi;
