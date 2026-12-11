import { AudioAppActionPayloadRequestMap, AudioAppActionPayloadResponseMap } from "@aud/common";
import { BrowserWebSocketManager, ErrorHandler, useWebSocket, WebSocketResponseListenerObj } from "@uxp/ui-lib";
import { getWSPath } from "@uxp/ui-lib";

export type AudioAppWebSocketResponseListener = WebSocketResponseListenerObj<AudioAppActionPayloadResponseMap>;
export type AudioAppErrorHandler = ErrorHandler<AudioAppActionPayloadRequestMap, AudioAppActionPayloadResponseMap>;

/** One connection per tab, shared by every placement of the app (page, System Center panel, health), each with its own client. */
export class AudioAppBrowserWebSocketManager extends BrowserWebSocketManager<
    AudioAppActionPayloadRequestMap,
    AudioAppActionPayloadResponseMap
> {
    private static instance: AudioAppBrowserWebSocketManager | null = null;

    private constructor(url: string) {
        super(url);
    }

    static getInstance(): AudioAppBrowserWebSocketManager {
        const url = getWSPath();
        if (!url) {
            throw new Error("WebSocket URL not set");
        }
        return this.instance ?? (this.instance = new AudioAppBrowserWebSocketManager(url));
    }
}

export const useAudioWebSocket = (listeners?: AudioAppWebSocketResponseListener, onError?: AudioAppErrorHandler) =>
    useWebSocket<AudioAppActionPayloadRequestMap, AudioAppActionPayloadResponseMap>(listeners, onError);
