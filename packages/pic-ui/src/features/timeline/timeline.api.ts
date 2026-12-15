import { TimelineDay, TimelinePhoto } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const timelineApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        getTimelineDays: builder.query<TimelineDay[], void>({ query: () => ({ url: apiUrl("timeline/days") }) }),
        getTimelineDay: builder.query<TimelinePhoto[], string>({ query: (date) => ({ url: apiUrl(`timeline/days/${date}`) }) }),
    }),
    overrideExisting: false,
});

export const { useGetTimelineDaysQuery, useGetTimelineDayQuery } = timelineApi;
