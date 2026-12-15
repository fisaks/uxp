import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const libraryApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        scanLibrary: builder.mutation<void, void>({ query: () => ({ url: apiUrl("library/scan"), method: "POST" }) }),
    }),
    overrideExisting: false,
});

export const { useScanLibraryMutation } = libraryApi;
