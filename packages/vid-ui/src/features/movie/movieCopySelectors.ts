import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "../../app/store";
import { copyKey } from "./movieCopySlice";

export const selectMovieCopy = (root: RootState, id: string, audio: number, stereo: boolean) => root.movieCopy.copies[copyKey(id, audio, stereo)];

/** A copy of the film that is waiting or being made, whoever asked for it; undefined when there is none. Of several, the one being made comes first. */
export const selectActiveMovieCopy = (root: RootState, id: string) => {
    const active = Object.values(root.movieCopy.copies).filter((copy) => copy.id === id && ["queued", "copying", "indexing"].includes(copy.status));
    return active.find((copy) => copy.status !== "queued") ?? active[0];
};

const RUNNING_FIRST = { copying: 0, indexing: 0, queued: 1 } as Record<string, number>;

/** The copies of all films that are waiting or being made, the ones being made first. */
export const selectActiveMovieCopies = createSelector(
    (root: RootState) => root.movieCopy.copies,
    (copies) =>
        Object.values(copies)
            .filter((copy) => copy.status in RUNNING_FIRST)
            .sort((a, b) => RUNNING_FIRST[a.status] - RUNNING_FIRST[b.status])
);

/** The copies that failed and were not tried again. */
export const selectFailedMovieCopies = createSelector(
    (root: RootState) => root.movieCopy.copies,
    (copies) => Object.values(copies).filter((copy) => copy.status === "failed")
);
