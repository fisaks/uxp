import type { RootState } from "../../app/store";

export const selectSubtitleDownloads = (root: RootState) => root.subtitle.state;
