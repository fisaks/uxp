import { ResumeReportRequest, ResumeState, SeriesAutoplayRequest } from "@vid/common";
import { apiUrl } from "../../api/home-video-api";
import { vidApi } from "../../app/vidApi";

export const resumeApi = vidApi.injectEndpoints({
    endpoints: (builder) => ({
        /** Where the logged in user stopped in what they watched, for the continue. */
        getResumeState: builder.query<ResumeState, void>({
            query: () => ({ url: apiUrl("resume"), method: "GET" }),
            providesTags: ["Resume"],
        }),
        /** Tells the BFF where the user is in a film or episode that plays in the browser. */
        reportResume: builder.mutation<void, { itemId: string } & ResumeReportRequest>({
            query: ({ itemId, ...data }) => ({ url: apiUrl(`resume/${itemId}`), method: "PUT", data }),
        }),
        /** Takes a film, clip or series off the continue. */
        removeResume: builder.mutation<void, string>({
            query: (itemId) => ({ url: apiUrl(`resume/${itemId}`), method: "DELETE" }),
            invalidatesTags: ["Resume"],
        }),
        /** Turns the autoplay of the next episode on or off for a series, or back to the default. */
        setSeriesAutoplay: builder.mutation<void, SeriesAutoplayRequest>({
            query: (data) => ({ url: apiUrl("series-autoplay"), method: "PUT", data }),
            invalidatesTags: ["Resume"],
        }),
    }),
});

export const { useGetResumeStateQuery, useRemoveResumeMutation, useReportResumeMutation, useSetSeriesAutoplayMutation } = resumeApi;
