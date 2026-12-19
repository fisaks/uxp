import { createListenerMiddleware, isAnyOf } from "@reduxjs/toolkit";
import type { RootState } from "../../app/store";
import { highlightAdded, highlightColorSet, highlightCleared, highlightRemoved, HIGHLIGHT_STORAGE_KEY } from "./highlightSlice";

export const highlightListenerMiddleware = createListenerMiddleware();

/** Keeps the highlights in localStorage after every change. */
highlightListenerMiddleware.startListening({
    matcher: isAnyOf(highlightAdded, highlightRemoved, highlightColorSet, highlightCleared),
    effect: (_action, api) => {
        try {
            localStorage.setItem(HIGHLIGHT_STORAGE_KEY, JSON.stringify((api.getState() as RootState).highlight.items));
        } catch {
            // Storage full or blocked: the highlights then last until the reload.
        }
    },
});
