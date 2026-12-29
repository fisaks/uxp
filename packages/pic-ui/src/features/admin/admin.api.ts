import { PicEndCardSettings, PicEndCardSettingsResponse } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

const END_CARD = "settings/end-card";

export const adminApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        getEndCardSettings: builder.query<PicEndCardSettingsResponse, void>({
            query: () => ({ url: apiUrl(END_CARD) }),
            providesTags: ["EndCardSettings"],
        }),
        setEndCardSettings: builder.mutation<PicEndCardSettingsResponse, PicEndCardSettings>({
            query: (data) => ({ url: apiUrl(END_CARD), method: "PUT", data }),
            invalidatesTags: ["EndCardSettings"],
        }),
        resetEndCardSettings: builder.mutation<PicEndCardSettingsResponse, void>({
            query: () => ({ url: apiUrl(END_CARD), method: "DELETE" }),
            invalidatesTags: ["EndCardSettings"],
        }),
    }),
});

export const { useGetEndCardSettingsQuery, useSetEndCardSettingsMutation, useResetEndCardSettingsMutation } = adminApi;
