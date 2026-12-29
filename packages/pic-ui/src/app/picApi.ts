import { createApi } from "@reduxjs/toolkit/query/react";
import { axiosBaseQuery } from "../api/axiosBaseQuery";

export const picApi = createApi({
    reducerPath: "picApi",
    baseQuery: axiosBaseQuery(),
    tagTypes: ["Timeline", "Guessed", "PhotoInfo", "Favorites", "Tags", "Albums", "Trash", "Flashback", "EndCardSettings"],
    endpoints: () => ({}), // Empty, features inject their endpoints
});
