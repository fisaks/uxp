import { useAppSelector } from "../../hooks";
import { selectCastShows } from "./castSelectors";

/** The height of one show in the cast bar, with the gap between them. */
export const CAST_ROW_PX = 60;

/** How far the other bars at the bottom of the page must move up to leave room for the cast bar. */
export const useCastOffset = (): number => useAppSelector(selectCastShows).filter((show) => !show.error).length * CAST_ROW_PX;
