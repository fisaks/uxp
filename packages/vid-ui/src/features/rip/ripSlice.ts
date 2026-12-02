import { AgentsState } from "@vid/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

const ripSlice = createSlice({
    name: "rip",
    initialState: { state: undefined as AgentsState | undefined },
    reducers: {
        /** The live state from the WebSocket. */
        agentsReceived: (slice, action: PayloadAction<AgentsState>) => {
            slice.state = action.payload;
        },
    },
});

export const { agentsReceived } = ripSlice.actions;
export const ripReducer = ripSlice.reducer;
