import { nanoid } from "@reduxjs/toolkit";
import axios from "axios";
import { createBinaryMessage, ErrorCodes, ErrorDetail, GenericActionPayloadMap, MAGIC_BINARY_PREFIX, WebSocketMessage, WebSocketResponse } from "@uxp/common";
import { ConnectDetails, ReconnectDetails } from "./webSocket.types";

const INITIAL_RECONNECT_TIMEOUT = 1000;

type RefreshResult = "ok" | "unauthorized" | "error";
let refreshInFlight: Promise<RefreshResult> | null = null;

/**
 * Refreshes the access token cookie. The access token is a session cookie that outlives the JWT inside it,
 * so a reconnecting socket would otherwise present an expired token. Shared across managers so that
 * concurrent reconnects trigger a single refresh.
 */
const refreshAccessToken = (): Promise<RefreshResult> => {
    if (!refreshInFlight) {
        refreshInFlight = axios.post("/api/refresh-token", {}, { withCredentials: true })
            .then((): RefreshResult => "ok")
            .catch((error): RefreshResult => axios.isAxiosError(error) && error.response?.status === 401 ? "unauthorized" : "error")
            .finally(() => { refreshInFlight = null; });
    }
    return refreshInFlight;
};

/** What travels on the wire. The connection does not know the action maps of the apps, the clients do. */
export type RawMessage = WebSocketMessage<string, GenericActionPayloadMap>;
export type RawResponse = WebSocketResponse<string, GenericActionPayloadMap>;

/** A client as the connection sees it, and what the connection tells it. Implemented by `BrowserWebSocketClient`. */
export type ConnectionClient = {
    /** Returns true when a handler for the action exists. */
    handleMessage(message: RawResponse, binaryData?: Uint8Array): boolean;
    handleError(props: { action: string; error: ErrorDetail; errorDetails?: object }): void;
    handleReconnect(details: ReconnectDetails): void;
    handleConnect(details: ConnectDetails): void;
};

export class RequestTimeoutError extends Error { }

// The messages are built where the action and payload types are known (the client), so replaying them needs no cast.
type ActiveSubscription = {
    send: () => void;
    sendUnsubscribe: (() => void) | null;
    count: number;
};

/**
 * The socket of one app: connect, reconnect, requests waiting for an answer and the ref-counted subscriptions.
 * It is not generic: it carries raw messages and the typed clients on top of it know what they mean.
 */
export class WebSocketConnection {
    private socket: WebSocket | null = null;
    private isConnected: boolean = false;
    private reconnectAttempts: number = 0;
    private maxReconnectAttempts: number = 5;
    private reconnectTimeout: number = INITIAL_RECONNECT_TIMEOUT;
    private reconnectTimeoutId: NodeJS.Timeout | null = null;
    private isReconnecting = false;

    private pendingRequests = new Map<string, { action: string, resolve: (response: RawResponse) => void }>();
    private clients = new Set<ConnectionClient>();
    private subscriptions = new Map<string, ActiveSubscription>();
    private remoteLost = false;
    private disconnectTimer?: ReturnType<typeof setTimeout>;

    constructor(private url: string) { }

    connect() {
        if (this.socket && this.socket.readyState !== WebSocket.CLOSED) {
            console.debug("[WebSocket] Already connected, skipping.");
            return;
        }
        console.log(`[WebSocket] Connecting to ${this.url}...`);
        const socket = new WebSocket(this.url);
        this.socket = socket;
        socket.binaryType = "arraybuffer";

        socket.onopen = () => {
            console.info(`[WebSocket] Connected: ${this.url}`);
            if (this.reconnectTimeoutId) {
                clearTimeout(this.reconnectTimeoutId);
                this.reconnectTimeoutId = null;
            }
            const wasReconnecting = this.isReconnecting;
            this.isConnected = true;
            this.remoteLost = false;
            this.resendSubscriptions();
            if (wasReconnecting) {
                this.handleReconnect({
                    phase: "success",
                    reconnectAttempts: this.reconnectAttempts,
                    maxReconnectAttempts: this.maxReconnectAttempts,
                    connected: true
                });
            }

            this.handleConnect({
                kind: wasReconnecting ? "reconnect" : "initial",
                url: this.url
            });
            this.reconnectAttempts = 0;
            this.isReconnecting = false;
            this.reconnectTimeout = INITIAL_RECONNECT_TIMEOUT;

        };

        socket.onmessage = (event) => {
            try {
                if (typeof event.data === "string") {
                    this.handleTextMessage(event.data);
                } else {
                    this.handleBinaryMessage(event.data);
                }
            } catch (error) {
                console.error("[WebSocket] Unexpected error processing message:", error);
            }
        };

        socket.onerror = (error) => {
            console.error("[WebSocket] Error:", error);
        };

        socket.onclose = (event) => {
            // A close event from a socket that has already been replaced or disconnected must not touch the current state.
            if (this.socket !== socket) return;
            this.isConnected = false;
            if (event.code === 1000) {
                console.info("[WebSocket] closed normally. No reconnection needed.");
                return;
            }
            console.warn(`[WebSocket] Disconnected (code: ${event.code}, reason: ${event.reason || "Unknown"})`);
            if (this.isReconnecting) {
                this.handleReconnect({
                    phase: "failed",
                    reconnectAttempts: this.reconnectAttempts,
                    maxReconnectAttempts: this.maxReconnectAttempts,
                    connected: false
                });

            }
            this.reconnect();
        };

    }

    private handleError(action: string, error: ErrorDetail, errorDetails?: object) {
        console.error(`[WebSocket] Error in action "${action}":`, error);
        this.clients.forEach((client) => client.handleError({ action, error, errorDetails }));
    }

    private handleReconnect(details: ReconnectDetails) {
        this.clients.forEach((client) => client.handleReconnect(details));
    }
    private handleConnect(details: ConnectDetails) {
        this.clients.forEach((client) => client.handleConnect(details));
    }

    private handleTextMessage(data: string) {
        try {
            console.info("[WebSocket Received text data");
            // Wire boundary: the connection does not know the maps, the clients that receive the message do.
            const message = JSON.parse(data) as RawResponse;

            if (message.id && this.pendingRequests.has(message.id)) {
                this.pendingRequests.get(message.id)!.resolve(message);
                this.pendingRequests.delete(message.id);
                return;
            }

            if (message.action === "uxp/remote_connection") {
                if (!message.success) {
                    this.remoteLost = true;
                    this.handleReconnect({
                        phase: message.error?.code === ErrorCodes.DISCONNECTED ? "remote_recovering" : "remote_down",
                        reconnectAttempts: 1,
                        maxReconnectAttempts: 1,
                        connected: false
                    });
                } else {
                    // The remote app forgets subscriptions with its socket, so replay them once it is back.
                    if (this.remoteLost) {
                        this.remoteLost = false;
                        this.resendSubscriptions();
                    }
                    this.handleReconnect({
                        phase: "remote_up",
                        reconnectAttempts: 1,
                        maxReconnectAttempts: 1,
                        connected: true
                    });
                }
            }
            if (!message.success && message.error) {
                this.handleError(message.action, message.error, message.errorDetails);
                return;
            }


            this.dispatchMessage(message);
        } catch (error) {
            console.error("[WebSocket] Error processing text message:", error);
        }
    }

    private handleBinaryMessage(data: ArrayBuffer) {
        try {
            const dataBuffer = new Uint8Array(data);
            if (dataBuffer.length < 8) {
                console.warn("[WebSocket] Received binary data but it's too short.");
                return;
            }

            const receivedPrefix = new TextDecoder("utf-8").decode(dataBuffer.slice(0, 4));
            if (receivedPrefix !== MAGIC_BINARY_PREFIX) {
                console.warn("[WebSocket] Received binary data with invalid prefix:", receivedPrefix);
                return;
            }
            console.info("[WebSocket] Received binary data", receivedPrefix);

            const headerLength = new DataView(dataBuffer.buffer).getUint32(4, false);
            const headerJson = new TextDecoder("utf-8").decode(dataBuffer.slice(8, 8 + headerLength));
            const header = JSON.parse(headerJson) as RawResponse;

            if (!header.success && header.error) {
                this.handleError(header.action, header.error, header.errorDetails);
                return;
            }

            const binaryData = dataBuffer.slice(8 + headerLength);
            this.dispatchMessage(header, binaryData);
        } catch (error) {
            console.error("[WebSocket] Error processing binary message:", error);
        }
    }

    private dispatchMessage(message: RawResponse, binaryData?: Uint8Array) {
        let handled = false;
        this.clients.forEach((client) => {
            if (client.handleMessage(message, binaryData)) handled = true;
        });
        if (!handled) {
            console.warn("[WebSocket] No handlers for WebSocket action:", message.action);
        }
    }


    clearReconnectDetails() {
        this.reconnectAttempts = 0;
        if (this.reconnectTimeoutId) {
            clearTimeout(this.reconnectTimeoutId);
            this.reconnectTimeoutId = null;
        }
    }
    private reconnect() {

        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            console.error("[WebSocket] Max reconnection attempts reached. Giving up.");
            return;
        }
        this.isReconnecting = true;
        const delay = Math.min(this.reconnectTimeout * 2 ** this.reconnectAttempts, 30000);
        console.log(`[WebSocket] Reconnecting in ${delay / 1000} seconds...`);

        this.reconnectAttempts++;
        this.handleReconnect({
            phase: "scheduled",
            delay,
            reconnectAttempts: this.reconnectAttempts,
            maxReconnectAttempts: this.maxReconnectAttempts,
            connected: false
        });
        this.reconnectTimeoutId = setTimeout(async () => {
            this.handleReconnect({
                phase: "trying",
                reconnectAttempts: this.reconnectAttempts,
                maxReconnectAttempts: this.maxReconnectAttempts,
                connected: false
            });
            if (await refreshAccessToken() === "unauthorized") {
                console.error("[WebSocket] Session expired (refresh token rejected). Giving up reconnecting.");
                this.reconnectAttempts = this.maxReconnectAttempts;
                this.isReconnecting = false;
                this.handleReconnect({
                    phase: "failed",
                    reconnectAttempts: this.reconnectAttempts,
                    maxReconnectAttempts: this.maxReconnectAttempts,
                    connected: false
                });
                return;
            }
            this.connect();
        }, delay);
    }

    send(message: RawMessage) {
        this.sendData(message.action, JSON.stringify(message));
    }

    sendBinary(message: RawMessage, data: ArrayBuffer | Uint8Array) {
        this.sendData(message.action, createBinaryMessage(message, data));
    }

    /** Sends the message with an id and resolves with the response that has the id, whether it succeeded or not. */
    request(message: RawMessage, timeoutMs: number): Promise<RawResponse> {
        if (!this.isConnected) {
            return Promise.reject(new Error("WebSocket not connected"));
        }
        return new Promise((resolve, reject) => {
            const id = nanoid();
            const timeout = setTimeout(() => {
                if (this.pendingRequests.delete(id)) reject(new RequestTimeoutError());
            }, timeoutMs);
            this.pendingRequests.set(id, {
                action: message.action,
                resolve: (response) => {
                    clearTimeout(timeout);
                    resolve(response);
                }
            });
            this.send({ ...message, id });
        });
    }

    attachClient(client: ConnectionClient) {
        this.clients.add(client);
        if (this.disconnectTimer) {
            clearTimeout(this.disconnectTimer);
            this.disconnectTimer = undefined;
        }
    }

    detachClient(client: ConnectionClient) {
        this.clients.delete(client);
        if (this.clients.size === 0) this.scheduleDisconnect();
    }

    private scheduleDisconnect() {
        if (this.disconnectTimer) return;
        console.info("[WebSocketManager] Scheduling disconnect, no active clients.");
        this.disconnectTimer = setTimeout(() => {
            this.disconnectTimer = undefined;
            // Re-check after delay, a placement may have remounted.
            if (this.clients.size === 0) {
                this.disconnect();
            }
        }, 100);
    }

    /**
     * Ref-counted subscription under `key`. `send` is called on every subscribe while connected, because each placement
     * has its own store and needs its own snapshot, and again after every reconnect and after the remote app comes back.
     * `sendUnsubscribe` is called when the last subscriber unsubscribes. Returns the unsubscribe function.
     */
    subscribe(key: string, send: () => void, sendUnsubscribe: (() => void) | null): () => void {
        let subscription = this.subscriptions.get(key);
        if (!subscription) {
            subscription = { send, sendUnsubscribe, count: 0 };
            this.subscriptions.set(key, subscription);
        }
        const active = subscription;
        active.count++;
        if (this.isOpen()) active.send();

        let unsubscribed = false;
        return () => {
            if (unsubscribed) return;
            unsubscribed = true;
            active.count--;
            if (active.count > 0) return;
            if (this.subscriptions.get(key) === active) this.subscriptions.delete(key);
            if (this.isOpen()) active.sendUnsubscribe?.();
        };
    }

    private resendSubscriptions() {
        this.subscriptions.forEach((subscription) => subscription.send());
    }

    private isOpen() {
        return this.socket?.readyState === WebSocket.OPEN;
    }

    disconnect() {
        if (this.reconnectTimeoutId) {
            clearTimeout(this.reconnectTimeoutId)
            this.reconnectTimeoutId = null;
        }
        this.socket?.close(1000, "Client disconnected.");
        this.socket = null;
        this.subscriptions.clear();
        this.isConnected = false;
        this.isReconnecting = false
        this.reconnectAttempts = 0;
        this.pendingRequests.forEach((o, id) => {
            o.resolve({
                action: o.action,
                id,
                success: false,
                error: { code: ErrorCodes.DISCONNECTED }
            });
        });
        this.pendingRequests.clear();
        console.info("[WebSocket] Disconnected.");

    }

    getConnectionStatus() {
        return this.isConnected;
    }

    getUrl() {
        return this.url;
    }

    private sendData(action: string, data: string | Uint8Array | ArrayBuffer) {
        try {
            if (this.socket?.readyState === WebSocket.OPEN) {
                this.socket.send(data);
            } else {
                console.warn("[WebSocket] not connected. Unable to send message.");
                this.handleError(action, { code: ErrorCodes.BROWSER_SEND_ERROR }, { message: "Error sending data" });
            }
        } catch (error) {
            console.error("[WebSocket] Error sending data:", error);
            this.handleError(action, { code: ErrorCodes.BROWSER_SEND_ERROR }, { message: "Error sending data", error });
        }
    }
}
