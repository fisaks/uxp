import { ErrorDetail, WebSocketAction, WebSocketMessage, WebSocketResponse } from "@uxp/common";
import { WebSocketError, WebSocketTimeoutError } from "./webSocket.errors";
import {
    ConnectDetails, ErrorHandler, ErrorHandlerProps, OnConnectListener, ReconnectDetails, ReconnectListener, UnsubscribeAction, WebSocketResponseEventHandler
} from "./webSocket.types";
import { ConnectionClient, RawResponse, RequestTimeoutError, WebSocketConnection } from "./WebSocketConnection";

const stableStringify = (value: unknown): string => JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0))
        : v);

/**
 * Listener scope for one placement (one `WebSocketProvider`). Several placements of an app share one
 * connection, but each has its own Redux store, so every push is delivered to every client that listens
 * for the action and every client gets its own subscription snapshot.
 */
export class BrowserWebSocketClient<
    ActionPayloadRequestMap extends { [K in WebSocketAction<ActionPayloadRequestMap>]: ActionPayloadRequestMap[K] },
    ActionPayloadResponseMap extends { [K in WebSocketAction<ActionPayloadResponseMap>]: ActionPayloadResponseMap[K] }
> implements ConnectionClient {
    private handlers = new Map<
        string,
        WebSocketResponseEventHandler<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>[]
    >();
    private errorHandlers: ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap>[] = [];
    private globalErrorHandler?: ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap>;
    private reconnectListeners: ReconnectListener[] = [];
    private connectListeners: OnConnectListener[] = [];
    private unsubscribes = new Set<() => void>();

    /** @internal Use `manager.createClient()`. */
    constructor(private connection: WebSocketConnection) { }

    /** Starts receiving pushes. Returns the function that stops it and unsubscribes this client's subscriptions. */
    attach(): () => void {
        this.connection.attachClient(this);
        return () => this.detach();
    }

    private detach() {
        this.unsubscribes.forEach((unsubscribe) => unsubscribe());
        this.unsubscribes.clear();
        this.connection.detachClient(this);
    }

    connect() {
        this.connection.connect();
    }

    clearReconnectDetails() {
        this.connection.clearReconnectDetails();
    }

    getConnectionStatus = () => this.connection.getConnectionStatus();

    subscribe<Action extends WebSocketAction<ActionPayloadRequestMap>>(
        action: Action,
        payload: ActionPayloadRequestMap[Action],
        unsubscribeAction?: UnsubscribeAction<ActionPayloadRequestMap, Action>
    ): () => void {
        // Without an explicit one it is the action with ":subscribe" replaced by ":unsubscribe"; actions that are not named that way have none.
        const unsubscribeName: string | null = unsubscribeAction !== undefined ? unsubscribeAction
            : action.includes(":subscribe") ? action.replace(":subscribe", ":unsubscribe") : null;
        const unsubscribeConnection = this.connection.subscribe(
            `${action}|${stableStringify(payload)}`,
            () => this.connection.send({ action, payload }),
            unsubscribeName === null ? null : () => this.connection.send({ action: unsubscribeName, payload }));
        const unsubscribe = () => {
            if (this.unsubscribes.delete(unsubscribe)) unsubscribeConnection();
        };
        this.unsubscribes.add(unsubscribe);
        return unsubscribe;
    }

    sendMessage<Action extends WebSocketAction<ActionPayloadRequestMap>>(message: WebSocketMessage<Action, ActionPayloadRequestMap>) {
        this.connection.send(message);
    }

    sendBinaryData<Action extends WebSocketAction<ActionPayloadRequestMap>>(
        message: WebSocketMessage<Action, ActionPayloadRequestMap>, data: ArrayBuffer | Uint8Array) {
        this.connection.sendBinary(message, data);
    }

    async sendMessageAsync<Action extends WebSocketAction<ActionPayloadRequestMap>>(
        message: WebSocketMessage<Action, ActionPayloadRequestMap>,
        timeoutMs: number = 15000
    ): Promise<WebSocketResponse<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap> |
        WebSocketResponse<WebSocketAction<ActionPayloadRequestMap>, ActionPayloadRequestMap>> {
        let response: RawResponse;
        try {
            response = await this.connection.request(message, timeoutMs);
        } catch (error) {
            if (error instanceof RequestTimeoutError) {
                throw new WebSocketTimeoutError<ActionPayloadRequestMap, ActionPayloadResponseMap>(message.action, timeoutMs);
            }
            throw error;
        }
        if (!response.success) {
            throw new WebSocketError<ActionPayloadRequestMap, ActionPayloadResponseMap>(
                message.action, response.error ? response.error : { code: "INTERNAL_SERVER_ERROR" }, response.errorDetails);
        }
        // Wire boundary: the server answers with the payload type of the map.
        return response as WebSocketResponse<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>;
    }

    onMessage<Action extends WebSocketAction<ActionPayloadResponseMap>>(action: Action,
        handler: WebSocketResponseEventHandler<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>) {
        const list = this.handlers.get(action);
        if (list) list.push(handler);
        else this.handlers.set(action, [handler]);
    }

    offMessage<Action extends WebSocketAction<ActionPayloadResponseMap>>(action: Action,
        handler?: WebSocketResponseEventHandler<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>) {
        const list = this.handlers.get(action);
        if (!list) return;
        const remaining = handler ? list.filter((h) => h !== handler) : [];
        if (remaining.length > 0) this.handlers.set(action, remaining);
        else this.handlers.delete(action);
    }

    setGlobalErrorHandler(handler: ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap> | undefined) {
        this.globalErrorHandler = handler;
    }

    onError(handler: ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap>) {
        if (!this.errorHandlers.includes(handler)) this.errorHandlers.push(handler);
    }

    offError(handler: ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap>) {
        this.errorHandlers = this.errorHandlers.filter((h) => h !== handler);
    }

    onReconnect(handler: ReconnectListener) {
        if (!this.reconnectListeners.includes(handler)) this.reconnectListeners.push(handler);
    }

    offReconnect(handler: ReconnectListener) {
        this.reconnectListeners = this.reconnectListeners.filter((h) => h !== handler);
    }

    /**
     * Called whenever the connection is up: when it opens and after every reconnect, and right away if it is
     * already open, so a placement that mounts late does not have to ask for the status itself.
     */
    onConnect(handler: OnConnectListener) {
        if (this.connectListeners.includes(handler)) return;
        this.connectListeners.push(handler);
        if (!this.connection.getConnectionStatus()) return;
        try {
            handler({ kind: "initial", url: this.connection.getUrl() });
        } catch (error) {
            console.error("[WebSocket] Error in connect listener:", error);
        }
    }

    offConnect(handler: OnConnectListener) {
        this.connectListeners = this.connectListeners.filter((h) => h !== handler);
    }

    /** @internal */
    handleMessage(message: RawResponse, binaryData?: Uint8Array): boolean {
        const list = this.handlers.get(message.action);
        if (!list) return false;
        // Wire boundary: a handler registered for an action gets the payload type of the map.
        const typed = message as WebSocketResponse<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>;
        [...list].forEach((handler) => {
            try {
                handler(typed, binaryData);
            } catch (error) {
                console.error(`[WebSocket] Error in handler for ${message.action}:`, error);
            }
        });
        return true;
    }

    /** @internal */
    handleError(rawProps: { action: string; error: ErrorDetail; errorDetails?: object }) {
        // Wire boundary: an error names the action of the map that it answers.
        const props = rawProps as ErrorHandlerProps<ActionPayloadRequestMap, ActionPayloadResponseMap>;
        let isHandled = false;
        for (const handler of [...this.errorHandlers]) {
            try {
                if (handler(props)) {
                    isHandled = true;
                    break;
                }
            } catch (handlerError) {
                console.error(`[WebSocket] Error in handler for ${props.action}:`, handlerError);
            }
        }
        // If no component handled the error, propagate it to the global error handler
        if (!isHandled && this.globalErrorHandler) {
            this.globalErrorHandler(props);
        }
    }

    /** @internal */
    handleReconnect(details: ReconnectDetails) {
        [...this.reconnectListeners].forEach((listener) => {
            try {
                listener(details);
            } catch (error) {
                console.error("[WebSocket] Error in reconnect listener:", error);
            }
        });
    }

    /** @internal */
    handleConnect(details: ConnectDetails) {
        [...this.connectListeners].forEach((listener) => {
            try {
                listener(details);
            } catch (error) {
                console.error("[WebSocket] Error in connect listener:", error);
            }
        });
    }
}
