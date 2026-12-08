import { ResumeReportRequest, ResumeState } from "@vid/common";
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
    }),
});

export const { useGetResumeStateQuery, useReportResumeMutation } = resumeApi;
