import { SubtitleDownloadsState } from "@vid/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

const subtitleSlice = createSlice({
    name: "subtitle",
    initialState: { state: undefined as SubtitleDownloadsState | undefined, retimed: {} as Record<string, number> },
    reducers: {
        /** The live state from the WebSocket, or the answer of the subscribe. */
        subtitlesReceived: (slice, action: PayloadAction<SubtitleDownloadsState>) => {
            slice.state = action.payload;
        },
        /** A subtitle file of the item was rewritten: the players load their subtitles again. */
        subtitleRetimed: (slice, action: PayloadAction<string>) => {
            slice.retimed[action.payload] = (slice.retimed[action.payload] ?? 0) + 1;
        },
    },
});

export const { subtitlesReceived, subtitleRetimed } = subtitleSlice.actions;
export const subtitleReducer = subtitleSlice.reducer;
