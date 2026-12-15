import { PicActionPayloadRequestMap, PicActionPayloadResponseMap } from "@pic/common";
import { BrowserWebSocketManager, ErrorHandler, getWSPath, WebSocketResponseListenerObj } from "@uxp/ui-lib";

export type PicWebSocketResponseListener = WebSocketResponseListenerObj<PicActionPayloadResponseMap>;
export type PicErrorHandler = ErrorHandler<PicActionPayloadRequestMap, PicActionPayloadResponseMap>;

/** One connection per tab. */
export class PicBrowserWebSocketManager extends BrowserWebSocketManager<PicActionPayloadRequestMap, PicActionPayloadResponseMap> {
    private static instance: PicBrowserWebSocketManager | null = null;

    private constructor(url: string) {
        super(url);
    }

    static getInstance(): PicBrowserWebSocketManager {
        const url = getWSPath();
        if (!url) {
            throw new Error("WebSocket URL not set");
        }
        return this.instance ?? (this.instance = new PicBrowserWebSocketManager(url));
    }
}
