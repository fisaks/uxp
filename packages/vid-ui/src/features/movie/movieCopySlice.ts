import { MovieCopyState } from "@vid/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

/** The key of a copy: the film, the audio track and whether it is the stereo one. */
export const copyKey = (id: string, audio: number, stereo: boolean) => `${id}|${audio}|${stereo}`;

const movieCopySlice = createSlice({
    name: "movieCopy",
    initialState: { copies: {} as Record<string, MovieCopyState> },
    reducers: {
        /** The live state of a copy from the WebSocket, or the answer of the request for it. */
        movieCopyReceived: (slice, action: PayloadAction<MovieCopyState>) => {
            const { id, audio, stereo } = action.payload;
            slice.copies[copyKey(id, audio, stereo)] = action.payload;
        },
    },
});

export const { movieCopyReceived } = movieCopySlice.actions;
export const movieCopyReducer = movieCopySlice.reducer;
