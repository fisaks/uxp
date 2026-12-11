import { WebSocketAction } from "@uxp/common";
import { BrowserWebSocketClient } from "./BrowserWebSocketClient";
import { WebSocketConnection } from "./WebSocketConnection";

/**
 * The connection of an app: one socket per tab, shared by every placement of the app (page, System Center panel, health).
 * Apps extend it with a singleton and their action maps. Code outside React sends through it; components use
 * `createClient()` (done by `WebSocketProvider`).
 */
export class BrowserWebSocketManager<
    ActionPayloadRequestMap extends { [K in WebSocketAction<ActionPayloadRequestMap>]: ActionPayloadRequestMap[K] },
    ActionPayloadResponseMap extends { [K in WebSocketAction<ActionPayloadResponseMap>]: ActionPayloadResponseMap[K] }
> {
    private connection: WebSocketConnection;
    // Never attached, it only sends: what the app sends through the manager.
    private sender: BrowserWebSocketClient<ActionPayloadRequestMap, ActionPayloadResponseMap>;

    protected constructor(url: string) {
        this.connection = new WebSocketConnection(url);
        this.sender = new BrowserWebSocketClient<ActionPayloadRequestMap, ActionPayloadResponseMap>(this.connection);
    }

    connect() { this.connection.connect(); }
    disconnect() { this.connection.disconnect(); }
    clearReconnectDetails() { this.connection.clearReconnectDetails(); }
    getConnectionStatus() { return this.connection.getConnectionStatus(); }

    sendMessage: BrowserWebSocketClient<ActionPayloadRequestMap, ActionPayloadResponseMap>["sendMessage"] = (message) => this.sender.sendMessage(message);
    sendMessageAsync: BrowserWebSocketClient<ActionPayloadRequestMap, ActionPayloadResponseMap>["sendMessageAsync"] = (message, timeoutMs) => this.sender.sendMessageAsync(message, timeoutMs);
    sendBinaryData: BrowserWebSocketClient<ActionPayloadRequestMap, ActionPayloadResponseMap>["sendBinaryData"] = (message, data) => this.sender.sendBinaryData(message, data);

    /**
     * A listener scope for one placement. Placements of an app share the socket but have their own action maps
     * (the page, the system drawer and the health page of an app each talk to the same server), so the maps are the client's own.
     */
    createClient<
        ClientRequestMap extends { [K in WebSocketAction<ClientRequestMap>]: ClientRequestMap[K] } = ActionPayloadRequestMap,
        ClientResponseMap extends { [K in WebSocketAction<ClientResponseMap>]: ClientResponseMap[K] } = ActionPayloadResponseMap
    >(): BrowserWebSocketClient<ClientRequestMap, ClientResponseMap> {
        return new BrowserWebSocketClient<ClientRequestMap, ClientResponseMap>(this.connection);
    }
}
