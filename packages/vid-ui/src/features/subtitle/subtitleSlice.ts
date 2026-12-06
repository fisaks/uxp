import { SubtitleDownloadsState } from "@vid/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

const subtitleSlice = createSlice({
    name: "subtitle",
    initialState: { state: undefined as SubtitleDownloadsState | undefined },
    reducers: {
        /** The live state from the WebSocket, or the answer of the subscribe. */
        subtitlesReceived: (slice, action: PayloadAction<SubtitleDownloadsState>) => {
            slice.state = action.payload;
        },
    },
});

export const { subtitlesReceived } = subtitleSlice.actions;
export const subtitleReducer = subtitleSlice.reducer;
