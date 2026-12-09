import { RefObject, useEffect, useRef } from "react";
import { useAppDispatch } from "../../hooks";
import { resumeApi, useReportResumeMutation } from "./resume.api";

/** While the item plays, its position is sent this often. A pause and the end send it at once. */
const REPORT_EVERY_MS = 10000;

/**
 * Tells the BFF where the user is in the film or episode of the video element, so that it can be continued: about every 10 s
 * while it plays, at a pause, at the end and when the video goes away. `deviceId` says where it plays, for the continue.
 * `knownDurationSec` is the length of the whole film: a file still being written reports a shorter duration, which would make the
 * position look like the end.
 */
export const useReportResume = (
    video: RefObject<HTMLVideoElement>,
    itemId: string | undefined,
    deviceId: string,
    enabled = true,
    knownDurationSec?: number
) => {
    const [report] = useReportResumeMutation();
    const dispatch = useAppDispatch();
    const reportRef = useRef(report);
    reportRef.current = report;

    useEffect(() => {
        const element = video.current;
        if (!element || !itemId || !enabled) return;
        // The last known place: when the video is replaced, the element no longer holds that of this item.
        let latest: { positionSec: number; durationSec: number } | undefined;
        let sentAt = 0;
        const send = () => {
            if (!latest) return Promise.resolve();
            sentAt = Date.now();
            return reportRef
                .current({ itemId, deviceId, ...latest })
                .unwrap()
                .catch(() => undefined);
        };
        const look = () => {
            const durationSec = knownDurationSec && knownDurationSec > 0 ? knownDurationSec : element.duration;
            if (durationSec > 0) latest = { positionSec: element.currentTime, durationSec };
        };
        const onTimeUpdate = () => {
            look();
            if (Date.now() - sentAt >= REPORT_EVERY_MS) send();
        };
        // A pause or the end changes what can be continued, so the pages that show it ask again.
        const onNow = () => {
            look();
            void send().then(() => dispatch(resumeApi.util.invalidateTags(["Resume"])));
        };
        element.addEventListener("timeupdate", onTimeUpdate);
        element.addEventListener("pause", onNow);
        element.addEventListener("ended", onNow);
        return () => {
            element.removeEventListener("timeupdate", onTimeUpdate);
            element.removeEventListener("pause", onNow);
            element.removeEventListener("ended", onNow);
            send();
        };
    }, [video, itemId, deviceId, enabled, knownDurationSec, dispatch]);
};
