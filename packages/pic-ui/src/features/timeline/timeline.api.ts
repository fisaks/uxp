import { PhotoInfo, TimelineDay, TimelinePhoto } from "@pic/common";
import { apiUrl } from "../../api/pic-urls";
import { picApi } from "../../app/picApi";

export const timelineApi = picApi.injectEndpoints({
    endpoints: (builder) => ({
        getTimelineDays: builder.query<TimelineDay[], void>({ query: () => ({ url: apiUrl("timeline/days") }), providesTags: ["Timeline"] }),
        getTimelineDay: builder.query<TimelinePhoto[], string>({ query: (date) => ({ url: apiUrl(`timeline/days/${date}`) }), providesTags: ["Timeline"] }),
        getPhotoInfo: builder.query<PhotoInfo, number>({ query: (id) => ({ url: apiUrl(`photos/${id}/info`) }) }),
    }),
    overrideExisting: false,
});

export const { useGetTimelineDaysQuery, useGetTimelineDayQuery, useGetPhotoInfoQuery } = timelineApi;
