import { PrefetchState } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const libraryApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        scanLibrary: builder.mutation<void, void>({ query: () => ({ url: apiUrl("library/scan"), method: "POST" }) }),
        startPrefetch: builder.mutation<void, void>({ query: () => ({ url: apiUrl("library/prefetch"), method: "POST" }) }),
        getPrefetchState: builder.query<PrefetchState, void>({ query: () => ({ url: apiUrl("library/prefetch") }) }),
    }),
    overrideExisting: false,
});

export const { useScanLibraryMutation, useStartPrefetchMutation, useGetPrefetchStateQuery } = libraryApi;
