import { createSelector } from "@reduxjs/toolkit";
import { shallowEqual } from "react-redux";
import type { RootState } from "../../app/store";
import { flashbackApi } from "../flashback/flashback.api";
import { timelineApi } from "../timeline/timeline.api";

export const selectHighlightItems = (root: RootState) => root.highlight.items;
export const selectHighlightActive = (root: RootState) => root.highlight.items.length > 0;

const selectApi = (root: RootState) => root.picApi;

/**
 * The photo ids of every highlighted tag or album, in the order of the items (an id list is undefined until it has loaded).
 * Reads only what the queries have cached; `HighlightSubscriptions` keeps them loaded and fresh. The result keeps its identity
 * while the lists are the same, so scrolling (days loading) does not redraw the tiles.
 */
export const selectHighlightSources = createSelector(
    [selectHighlightItems, selectApi],
    (items, picApi) => {
        const state = { picApi };
        return items.map((item) => {
            if (item.kind === "tag") return timelineApi.endpoints.getTaggedPhotos.select(item.id)(state).data?.photos;
            if (item.kind === "flashback") return flashbackApi.endpoints.getFlashback.select(item.id)(state).data?.photos;
            return timelineApi.endpoints.getAlbum.select(item.id)(state).data?.photos;
        });
    },
    { memoizeOptions: { resultEqualityCheck: shallowEqual } }
);
