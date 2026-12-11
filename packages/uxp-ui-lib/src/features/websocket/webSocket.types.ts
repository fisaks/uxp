import { ErrorDetail, WebSocketAction, WebSocketActionUnion, WebSocketResponse } from "@uxp/common";

export type WebSocketResponseListenerObj<ActionPayloadResponseMap> = {
    [Action in WebSocketAction<ActionPayloadResponseMap>]?: WebSocketResponseEventHandler<Action, ActionPayloadResponseMap>;
}

export type WebSocketResponseListener<Action extends WebSocketAction<ActionPayloadMap>, ActionPayloadMap> = {
    action: Action;
    handler: WebSocketResponseEventHandler<Action, ActionPayloadMap>;
}
export type WebSocketResponseEventHandler<Action extends WebSocketAction<ActionPayloadMap>, ActionPayloadMap> =
    (message: WebSocketResponse<Action, ActionPayloadMap>, data?: Uint8Array) => void;

export type ReconnectDetails = {
    phase: "scheduled" | "trying" | "success" | "failed" | "remote_recovering" | "remote_down" | "remote_up";
    delay?: number;
    reconnectAttempts: number;
    maxReconnectAttempts: number;
    connected: boolean
}
export type ConnectDetails = {
    kind: "initial" | "reconnect";
    url: string;
};
export type ReconnectListener = (details: ReconnectDetails) => void
export type OnConnectListener = (details: ConnectDetails) => void;

export type ErrorHandlerProps<ActionPayloadRequestMap, ActionPayloadResponseMap> = {
    action: WebSocketActionUnion<ActionPayloadRequestMap, ActionPayloadResponseMap>;
    error: ErrorDetail;
    errorDetails?: object;
}
export type ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap> = (props: ErrorHandlerProps<ActionPayloadRequestMap, ActionPayloadResponseMap>) => boolean;

/**
 * The actions that can undo a subscription to `Action`: the ones whose payload accepts the payload that was subscribed with.
 * `null` means that the server has no unsubscribe and keeps the subscription until the socket closes.
 */
export type UnsubscribeAction<ActionPayloadRequestMap, Action extends WebSocketAction<ActionPayloadRequestMap>> =
    | { [K in WebSocketAction<ActionPayloadRequestMap>]: ActionPayloadRequestMap[Action] extends ActionPayloadRequestMap[K] ? K : never }[WebSocketAction<ActionPayloadRequestMap>]
    | null;
