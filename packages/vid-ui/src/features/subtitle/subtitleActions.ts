import { SubtitleQueueEntry, SubtitleSearchResult } from "@vid/common";
import { VideoAppBrowserWebSocketManager } from "../../app/VideoBrowserWebSocketManager";

const socket = () => VideoAppBrowserWebSocketManager.getInstance();

/** Searching costs no download. */
export const sendSubtitleSearch = (item: string, language: string) =>
    socket()
        .sendMessageAsync({ action: "subtitle_search", payload: { item, language } })
        .then((response) => (response.payload ?? { candidates: [] }) as SubtitleSearchResult);

/** The answer says what was queued and what was left out. The BFF pushes the new queue to every subscriber. */
export const sendSubtitleQueue = (entries: SubtitleQueueEntry[]) =>
    socket().sendMessageAsync({ action: "subtitle_queue", payload: { entries } });

export const sendSubtitleCancel = (id: string) => socket().sendMessageAsync({ action: "subtitle_cancel", payload: { id } });

export const sendSubtitleRetry = (id: string) => socket().sendMessageAsync({ action: "subtitle_retry", payload: { id } });

export const sendSubtitleClearDone = () => socket().sendMessageAsync({ action: "subtitle_clear_done", payload: {} });
