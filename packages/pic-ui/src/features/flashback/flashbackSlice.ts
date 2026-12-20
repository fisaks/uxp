import { FlashbackRenderMode, FlashbackRenderState } from "@pic/common";
import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import type { RootState } from "../../app/store";

export const renderKey = (flashbackId: number, mode: FlashbackRenderMode) => `${flashbackId}:${mode}`;

const flashbackSlice = createSlice({
    name: "flashback",
    initialState: { renders: {} as Record<string, FlashbackRenderState> },
    reducers: {
        /** The latest state of each render, from the WebSocket or the answer of the request that queued it. */
        renderStatesReceived: (slice, action: PayloadAction<FlashbackRenderState[]>) => {
            for (const s of action.payload) slice.renders[renderKey(s.flashbackId, s.mode)] = s;
        },
    },
});

export const { renderStatesReceived } = flashbackSlice.actions;
export const flashbackReducer = flashbackSlice.reducer;

export const selectRender = (
    root: RootState,
    flashbackId: number | undefined,
    mode: FlashbackRenderMode
): FlashbackRenderState | undefined => (flashbackId === undefined ? undefined : root.flashback.renders[renderKey(flashbackId, mode)]);
