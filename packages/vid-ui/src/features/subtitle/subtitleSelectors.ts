import type { RootState } from "../../app/store";

export const selectSubtitleDownloads = (root: RootState) => root.subtitle.state;

/** How many times the subtitle files of the item were rewritten: a change of it makes a video load them again. */
export const selectSubtitleRevision = (root: RootState, id: string) => root.subtitle.retimed[id] ?? 0;
