import { TimelinePhoto } from "@pic/common";
import { useCallback, useState } from "react";
import { useAppDispatch } from "../../hooks";
import { timelineApi } from "../timeline/timeline.api";

type Playing = { photos: TimelinePhoto[]; startIndex: number };

/** A slideshow over timeline photos, which are read a day at a time: one whole day (starting at a photo), or a fixed list (the selection). */
export const useTimelineSlideshow = () => {
    const dispatch = useAppDispatch();
    const [playing, setPlaying] = useState<Playing | null>(null);

    /** The day's photos for several days, in the order given. */
    const fetchDays = useCallback(
        (dates: string[]) =>
            Promise.all(
                dates.map((date) => {
                    const request = dispatch(timelineApi.endpoints.getTimelineDay.initiate(date));
                    return request.unwrap().finally(() => request.unsubscribe());
                })
            ),
        [dispatch]
    );

    /** The whole day, starting at photo `index`; at the end it goes round to the first photo of the day. */
    const startFromDay = useCallback(
        async (date: string, index: number) => {
            const [photos] = await fetchDays([date]);
            setPlaying({ photos, startIndex: index });
        },
        [fetchDays]
    );

    const startWithPhotos = useCallback((photos: TimelinePhoto[]) => setPlaying({ photos, startIndex: 0 }), []);
    const close = useCallback(() => setPlaying(null), []);
    return { playing, fetchDays, startFromDay, startWithPhotos, close };
};
