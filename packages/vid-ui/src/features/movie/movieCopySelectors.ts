import type { RootState } from "../../app/store";
import { copyKey } from "./movieCopySlice";

export const selectMovieCopy = (root: RootState, id: string, audio: number, stereo: boolean) => root.movieCopy.copies[copyKey(id, audio, stereo)];
