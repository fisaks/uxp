import type { RootState } from "../../app/store";

export const selectCastShows = (root: RootState) => root.cast.shows;
