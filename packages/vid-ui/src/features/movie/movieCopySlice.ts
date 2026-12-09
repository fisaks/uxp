import { MovieCopyState, MovieCopyStatus } from "@vid/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

/** The key of a copy: the film, the audio track and whether it is the stereo one. */
export const copyKey = (id: string, audio: number, stereo: boolean) => `${id}|${audio}|${stereo}`;

const IN_PROGRESS: MovieCopyStatus[] = ["queued", "copying", "indexing"];

const movieCopySlice = createSlice({
    name: "movieCopy",
    initialState: { copies: {} as Record<string, MovieCopyState> },
    reducers: {
        /** The live state of a copy from the WebSocket, or the answer of the request for it. */
        movieCopyReceived: (slice, action: PayloadAction<MovieCopyState>) => {
            const { id, audio, stereo } = action.payload;
            slice.copies[copyKey(id, audio, stereo)] = action.payload;
        },
        /** All the copies that are waiting or being made, as the BFF has them now: one this browser holds as active but the list lacks is gone (the BFF restarted). */
        movieCopyJobsReceived: (slice, action: PayloadAction<MovieCopyState[]>) => {
            const listed = new Set(action.payload.map(({ id, audio, stereo }) => copyKey(id, audio, stereo)));
            for (const [key, copy] of Object.entries(slice.copies)) {
                if (!listed.has(key) && IN_PROGRESS.includes(copy.status)) slice.copies[key] = { ...copy, status: "idle", percent: undefined, playing: undefined };
            }
            for (const copy of action.payload) slice.copies[copyKey(copy.id, copy.audio, copy.stereo)] = copy;
        },
    },
});

export const { movieCopyReceived, movieCopyJobsReceived } = movieCopySlice.actions;
export const movieCopyReducer = movieCopySlice.reducer;
