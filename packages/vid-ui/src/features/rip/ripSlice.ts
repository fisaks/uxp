import { AgentsState } from "@vid/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";

const ripSlice = createSlice({
    name: "rip",
    initialState: { state: undefined as AgentsState | undefined, selectedAgentId: undefined as string | undefined },
    reducers: {
        /** The live state from the WebSocket. */
        agentsReceived: (slice, action: PayloadAction<AgentsState>) => {
            slice.state = action.payload;
        },
        /** The agent the user works with: its disc and its series progress are what the page shows. */
        agentSelected: (slice, action: PayloadAction<string>) => {
            slice.selectedAgentId = action.payload;
        },
    },
});

export const { agentsReceived, agentSelected } = ripSlice.actions;
export const ripReducer = ripSlice.reducer;
