import type { RootState } from "../../app/store";
import { copyKey } from "./movieCopySlice";

export const selectMovieCopy = (root: RootState, id: string, audio: number, stereo: boolean) => root.movieCopy.copies[copyKey(id, audio, stereo)];

/** A copy of the film that is waiting or being made, whoever asked for it; undefined when there is none. Of several, the one being made comes first. */
export const selectActiveMovieCopy = (root: RootState, id: string) => {
    const active = Object.values(root.movieCopy.copies).filter((copy) => copy.id === id && ["queued", "copying", "indexing"].includes(copy.status));
    return active.find((copy) => copy.status !== "queued") ?? active[0];
};
