import { ResumeReportRequest } from "@vid/common";
import { apiUrl } from "../../api/home-video-api";
import { vidApi } from "../../app/vidApi";

export const resumeApi = vidApi.injectEndpoints({
    endpoints: (builder) => ({
        /** Tells the BFF where the user is in a film or episode that plays in the browser. */
        reportResume: builder.mutation<void, { itemId: string } & ResumeReportRequest>({
            query: ({ itemId, ...body }) => ({ url: apiUrl(`resume/${itemId}`), method: "PUT", body }),
        }),
    }),
});

export const { useReportResumeMutation } = resumeApi;
