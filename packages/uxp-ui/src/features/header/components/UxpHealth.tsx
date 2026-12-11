import React, { useMemo } from "react";
import { ProviderSubscription, WebSocketProvider } from "@uxp/ui-lib";
import { UxpBrowserWebSocketManager, UxpActionPayloadRequestMap, UxpActionPayloadResponseMap, UxpErrorHandler, UxpWebSocketResponseListener } from "../../../app/UxpBrowserWebSocketManager";
import { useAppDispatch } from "../../../hooks";
import { healthSnapshotReceived } from "../healthSlice";

const SUBSCRIPTIONS: ProviderSubscription<UxpActionPayloadRequestMap>[] = [
    { action: "uxp:subscribe", payload: { patterns: ["health/*"] } }
];
const IGNORE_ERROR: UxpErrorHandler = () => true;

export const UxpHealth: React.FC = () => {
    const dispatch = useAppDispatch();
    const ws = useMemo(() => UxpBrowserWebSocketManager.getInstance(), []);

    const listeners: UxpWebSocketResponseListener = useMemo(() => ({
        "uxp:health:snapshot": (message) => {
            if (message.payload && "appId" in message.payload) {
                dispatch(healthSnapshotReceived(message.payload));
            }
        },
    }), [dispatch]);

    return (
        <WebSocketProvider<UxpActionPayloadRequestMap, UxpActionPayloadResponseMap>
            wsInstance={ws} listeners={listeners} onError={IGNORE_ERROR} subscriptions={SUBSCRIPTIONS}>
            {null}
        </WebSocketProvider>
    );
};
