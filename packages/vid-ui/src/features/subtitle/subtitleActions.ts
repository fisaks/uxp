import {
    SubtitleCue,
    SubtitleEditParams,
    SubtitleLines,
    SubtitleQueueEntry,
    SubtitleRetimeParams,
    SubtitleSearchResult,
} from "@vid/common";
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

/** The first and the last line of a subtitle of the item. */
export const sendSubtitleLines = (item: string, language: string) =>
    socket()
        .sendMessageAsync({ action: "subtitle_lines", payload: { item, language } })
        .then((response) => response.payload as SubtitleLines);

/** Rewrites the subtitle file with the times moved, and stretched when the last line is given too. */
export const sendSubtitleRetime = (params: SubtitleRetimeParams) =>
    socket().sendMessageAsync({ action: "subtitle_retime", payload: params });

/** Deletes a downloaded subtitle and remembers its file as a bad fit for the item. The library is scanned again. */
export const sendSubtitleRemove = (item: string, language: string) =>
    socket().sendMessageAsync({ action: "subtitle_remove", payload: { item, language } });

/** Every cue of a subtitle file as it is in the file, in order. */
export const sendSubtitleCues = (item: string, language: string) =>
    socket()
        .sendMessageAsync({ action: "subtitle_cues", payload: { item, language } })
        .then((response) => (response.payload ?? []) as SubtitleCue[]);

/** Rewrites the text of the cues given by index. The times stay. */
export const sendSubtitleEdit = (params: SubtitleEditParams) => socket().sendMessageAsync({ action: "subtitle_edit", payload: params });
