import { ScanState } from "@pic/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

const scanSlice = createSlice({
    name: "scan",
    initialState: { state: undefined as ScanState | undefined },
    reducers: {
        /** The live state from the WebSocket, or the answer of the subscribe. */
        scanReceived: (slice, action: PayloadAction<ScanState>) => {
            slice.state = action.payload;
        },
    },
});

export const { scanReceived } = scanSlice.actions;
export const scanReducer = scanSlice.reducer;
