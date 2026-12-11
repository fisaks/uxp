import { createContext, useContext } from "react";
import { BrowserWebSocketClient } from "./BrowserWebSocketClient";
import { WebSocketAction } from "@uxp/common";

interface WebSocketContextType<
    ActionPayloadRequestMap extends { [K in WebSocketAction<ActionPayloadRequestMap>]: ActionPayloadRequestMap[K] },
    ActionPayloadResponseMap extends { [K in WebSocketAction<ActionPayloadResponseMap>]: ActionPayloadResponseMap[K] }
> {
    client: BrowserWebSocketClient<ActionPayloadRequestMap, ActionPayloadResponseMap>;
}

export const WebSocketContext = createContext<WebSocketContextType<any, any> | undefined>(undefined);

export const useWebSocketContext = <
    ActionPayloadRequestMap extends { [K in WebSocketAction<ActionPayloadRequestMap>]: ActionPayloadRequestMap[K] },
    ActionPayloadResponseMap extends { [K in WebSocketAction<ActionPayloadResponseMap>]: ActionPayloadResponseMap[K] }
>() => {
    const context = useContext(WebSocketContext);
    if (!context) {
        throw new Error("useWebSocketContext must be used within a WebSocketProvider");
    }
    return context.client as BrowserWebSocketClient<ActionPayloadRequestMap, ActionPayloadResponseMap>;
};
