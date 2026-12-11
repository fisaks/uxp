import { WebSocketAction } from "@uxp/common";
import { useCallback, useEffect } from "react";
import { ErrorHandler, WebSocketResponseEventHandler, WebSocketResponseListenerObj } from "./webSocket.types";
import { useWebSocketContext } from "./WebSocketContext";



export const useWebSocket = <ActionPayloadRequestMap, ActionPayloadResponseMap>(
    listeners?: WebSocketResponseListenerObj<ActionPayloadResponseMap>,
    onError?: ErrorHandler<ActionPayloadRequestMap, ActionPayloadResponseMap>) => {
    const client = useWebSocketContext<ActionPayloadRequestMap, ActionPayloadResponseMap>();

    useEffect(() => {
        if (listeners) {
            Object.entries(listeners).forEach(([action, handler]) => {
                client.onMessage(action as WebSocketAction<ActionPayloadResponseMap>,
                    handler as WebSocketResponseEventHandler<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>);
            });
        }
        if (onError) {
            client.onError(onError);
        }

        return () => {
            if (listeners) {
                Object.entries(listeners).forEach(([action, handler]) => {
                    client.offMessage(action as WebSocketAction<ActionPayloadResponseMap>,
                        handler as WebSocketResponseEventHandler<WebSocketAction<ActionPayloadResponseMap>, ActionPayloadResponseMap>);
                });
            }
            if (onError) {
                client.offError(onError);
            }
        };
    }, [client, listeners, onError]);

    const sendMessage = useCallback(<A extends WebSocketAction<ActionPayloadRequestMap>>
        (action: A, payload: ActionPayloadRequestMap[A]) => {
        client.sendMessage({ action, payload });
    }, [client]);

    const sendMessageAsync = useCallback(<A extends WebSocketAction<ActionPayloadRequestMap>>
        (action: A, payload: ActionPayloadRequestMap[A], timeoutMs?: number) => {
        return client.sendMessageAsync({ action, payload }, timeoutMs);
    }, [client]);

    const sendBinaryMessage = useCallback(<A extends WebSocketAction<ActionPayloadRequestMap>>
        (action: A, payload: ActionPayloadRequestMap[A], data: Uint8Array|ArrayBuffer) => {
        return client.sendBinaryData({ action, payload }, data);
    }, [client]);


    return {
        sendMessage,
        sendMessageAsync,
        sendBinaryMessage,
        getConnectionStatus: client.getConnectionStatus,
    };
};

export default useWebSocket;
