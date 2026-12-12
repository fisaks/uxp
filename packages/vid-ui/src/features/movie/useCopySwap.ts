import { RefObject, useEffect, useState } from "react";
import { isStreamReady } from "../../api/home-video-urls";
import { Resume } from "./resume.type";

const POLL_MS = 5000;

/** Added to the address to make the video load it again; the browser does not send it, so the request is the same. */
const SWAPPED = "#finished";

type Status = { copying: boolean; ready: boolean; swapped: boolean };

/**
 * A film that is played while its copy (another audio track, or stereo) is still being written cannot be seeked. While that goes on this
 * asks the BFF every few seconds, and when the copy is finished the video is loaded again from it, at the same time and play state.
 * It changes at a moment the viewer does not notice: at once when the video is paused, and otherwise when it is paused or sought,
 * so a film that is just watched is not interrupted. A seek that starts the change does not move the film, see below.
 * `src` is not set before the first answer, since a film that is ready must not start as a copy that is being written.
 */
export const useCopySwap = (url: string | undefined, video: RefObject<HTMLVideoElement | null>, onSwap: (resume: Resume) => void) => {
    const [status, setStatus] = useState<Status>();

    useEffect(() => {
        setStatus(undefined);
        if (!url) return;
        let current = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        // Whether the film started as a copy being written, set by the first answer.
        let copying: boolean | undefined;
        const check = () =>
            isStreamReady(url)
                .then((ready) => {
                    if (!current) return;
                    copying ??= !ready;
                    setStatus((before) => ({ copying: copying!, ready, swapped: before?.swapped ?? false }));
                    if (!ready) timer = setTimeout(check, POLL_MS);
                })
                .catch(() => {
                    if (!current) return;
                    // No answer: play as it is the first time, and ask again while it plays.
                    copying ??= false;
                    setStatus((before) => before ?? { copying: false, ready: true, swapped: false });
                    if (copying) timer = setTimeout(check, POLL_MS);
                });
        check();
        return () => {
            current = false;
            if (timer) clearTimeout(timer);
        };
    }, [url]);

    const waiting = !!status && status.copying && status.ready && !status.swapped;
    useEffect(() => {
        const element = video.current;
        if (!waiting || !element) return;
        const swap = (time: number, playing: boolean) => {
            onSwap({ time, playing });
            setStatus((before) => before && { ...before, swapped: true });
        };
        if (element.paused) {
            swap(element.currentTime, false);
            return;
        }
        // A seek in a file that cannot be seeked is reset to the start before the event is sent, so the place the viewer wanted is lost.
        // The film goes on from where it was; the next seek works.
        let last = element.currentTime;
        const follow = () => {
            if (!element.seeking) last = element.currentTime;
        };
        const paused = () => swap(element.currentTime, false);
        const sought = () => swap(last, true);
        element.addEventListener("timeupdate", follow);
        element.addEventListener("pause", paused);
        element.addEventListener("seeking", sought);
        return () => {
            element.removeEventListener("timeupdate", follow);
            element.removeEventListener("pause", paused);
            element.removeEventListener("seeking", sought);
        };
    }, [waiting]);

    return {
        /** True when the finished file can be loaded, which happens at the next pause or seek. */
        ready: !!status && status.ready,
        src: status && url && (status.swapped ? `${url}${SWAPPED}` : url),
        /** True while the film plays from a copy that is being written, or is finished and not loaded yet. */
        copying: !!status && status.copying && !status.swapped,
    };
};
