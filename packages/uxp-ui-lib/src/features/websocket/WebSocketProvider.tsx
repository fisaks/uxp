import { WebSocketAction } from "@uxp/common";
import { useEffect, useMemo } from "react";
import { BrowserWebSocketManager } from "./BrowserWebSocketManager";
import { ErrorHandler, UnsubscribeAction, OnConnectListener, ReconnectDetails, ReconnectListener, WebSocketResponseEventHandler, WebSocketResponseListenerObj } from "./webSocket.types";
import { WebSocketContext } from "./WebSocketContext";




export type ProviderSubscription<ActionPayloadRequestMap> = {
    [A in WebSocketAction<ActionPayloadRequestMap>]: {
        action: A;
        payload: ActionPayloadRequestMap[A];
        unsubscribeAction?: UnsubscribeAction<ActionPayloadRequestMap, A>;
    }
}[WebSocketAction<ActionPayloadRequestMap>];

interface WebSocketProviderProps<
    ActionPayloadRequestMap extends { [K in WebSocketAction<ActionPayloadRequestMap>]: ActionPayloadRequestMap[K] },
    ActionPayloadResponseMap extends { [K in WebSocketAction<ActionPayloadResponseMap>]: ActionPayloadResponseMap[K] }
> {
    /** The shared manager of the app. Placements with their own action maps (system, health) share it with the main one. */
    wsInstance: BrowserWebSocketManager<any, any>;
    listeners: WebSocketResponseListenerObj<ActionPayloadResponseMap>
    onError: ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap>,
    reconnectListener?: ReconnectListener;
    onConnect?: OnConnectListener;
    /** Subscribed while the provider is mounted. Must be a stable reference (module constant or memoized). */
    subscriptions?: ProviderSubscription<ActionPayloadRequestMap>[];
    children: React.ReactNode;
}

export const WebSocketProvider = <ActionPayloadRequestMap, ActionPayloadResponseMap>({
    wsInstance,
    listeners,
    onError,
    reconnectListener,
    onConnect,
    subscriptions,
    children,
}: WebSocketProviderProps<ActionPayloadRequestMap, ActionPayloadResponseMap>) => {


    // One client per placement. It only registers with the manager in the effect below, so a render that React discards leaves nothing behind.
    const client = useMemo(() => wsInstance.createClient<ActionPayloadRequestMap, ActionPayloadResponseMap>(), [wsInstance]);

    useEffect(() => {
        const detach = client.attach();
        client.connect();
        return detach;
    }, [client]);

    useEffect(() => {

        console.info("[WebSocketProvider] Attaching event handlers");
        Object.entries(listeners).forEach(([action, handler]) => {
            client.onMessage(action as WebSocketAction<ActionPayloadResponseMap>,
                handler as WebSocketResponseEventHandler<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>);
        });

        return () => {
            console.info("[WebSocketProvider] DeAttaching event handlers");
            Object.entries(listeners).forEach(([action, handler]) => {
                client.offMessage(action as WebSocketAction<ActionPayloadResponseMap>,
                    handler as WebSocketResponseEventHandler<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>);
            });

        };
    }, [client, listeners]);

    useEffect(() => {
        if (!subscriptions) return;
        const unsubscribes = subscriptions.map((s) => client.subscribe(s.action, s.payload, s.unsubscribeAction));
        return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
    }, [client, subscriptions]);

    useEffect(() => {
        client.setGlobalErrorHandler(onError);
        return () => {
            client.setGlobalErrorHandler(undefined);
        };
    }, [client, onError]);

    useEffect(() => {
        if (reconnectListener) {
            client.onReconnect(reconnectListener);
        }
        return () => {
            if (reconnectListener)
                client.offReconnect(reconnectListener)
        };
    }, [client, reconnectListener]);

    useEffect(() => {
        if (onConnect) {
            client.onConnect(onConnect);
        }
        return () => {
            if (onConnect)
                client.offConnect(onConnect)
        };
    }, [client, onConnect]);
    return <WebSocketContext.Provider value={{ client }}>
        {children}
    </WebSocketContext.Provider>
};

export default WebSocketProvider;
