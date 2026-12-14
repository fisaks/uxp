import { PicStatus } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const statusApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        getStatus: builder.query<PicStatus, void>({ query: () => ({ url: apiUrl("status") }) }),
    }),
    overrideExisting: false,
});

export const { useGetStatusQuery } = statusApi;
