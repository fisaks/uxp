import { ResumeEntry } from "@vid/common";
import { useVideos, VideoInfo } from "../video/useVideos";
import { useGetResumeStateQuery } from "./resume.api";

/** How many items the page of the continue shows. */
export const CONTINUE_ITEMS = 20;

export type ContinueItem = { entry: ResumeEntry; video: VideoInfo; path: string };

/** What the user left in the middle, the latest first: a film, a clip, or the episode of a series left last. Each has the page where Continue is. */
export const useContinueItems = (): ContinueItem[] | undefined => {
    const { data } = useGetResumeStateQuery(undefined, { refetchOnMountOrArgChange: true });
    const findVideo = useVideos();
    if (!data) return undefined;
    const seen = new Set<string>();
    return data.entries
        .flatMap((entry) => {
            const video = findVideo(entry.itemId);
            // The episodes of a series share its page, so only the one left last shows.
            if (!video?.path || seen.has(video.path)) return [];
            seen.add(video.path);
            return [{ entry, video, path: video.path }];
        })
        .slice(0, CONTINUE_ITEMS);
};
