import { CastSlideshowState } from "@pic/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

const castSlice = createSlice({
    name: "cast",
    initialState: { shows: [] as CastSlideshowState[] },
    reducers: {
        /** The live state from the WebSocket, or the answer of a command. A show that ended with an error comes once with `error` set. */
        castReceived: (slice, action: PayloadAction<CastSlideshowState[]>) => {
            slice.shows = action.payload;
        },
    },
});

export const { castReceived } = castSlice.actions;
export const castReducer = castSlice.reducer;
