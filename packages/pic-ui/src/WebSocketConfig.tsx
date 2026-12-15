import { ProviderSubscription, WebSocketProvider } from "@uxp/ui-lib";
import { PicActionPayloadRequestMap } from "@pic/common";
import React, { useCallback, useMemo } from "react";
import { picApi } from "./app/picApi";
import { PicBrowserWebSocketManager, PicErrorHandler, PicWebSocketResponseListener } from "./app/PicBrowserWebSocketManager";
import { scanReceived } from "./features/library/scanSlice";
import { useAppDispatch } from "./hooks";

const SUBSCRIPTIONS: ProviderSubscription<PicActionPayloadRequestMap>[] = [{ action: "library_subscribe", payload: {} }];

/** Keeps the scan progress in the store live: the BFF pushes it over the WebSocket. */
export const WebSocketConfig: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const dispatch = useAppDispatch();
    const ws = useMemo(() => PicBrowserWebSocketManager.getInstance(), []);

    const listeners: PicWebSocketResponseListener = useMemo(
        () => ({
            library_subscribe: (message) => message.payload && dispatch(scanReceived(message.payload)),
            library_state: (message) => {
                if (!message.payload) return;
                dispatch(scanReceived(message.payload));
                // What the scan found is on the timeline.
                if (!message.payload.scanning) dispatch(picApi.util.invalidateTags(["Timeline"]));
            },
        }),
        [dispatch]
    );

    const onError: PicErrorHandler = useCallback(({ action, error, errorDetails }) => {
        console.error(`Error in WebSocket action ${action}`, error, errorDetails);
        return true;
    }, []);

    return (
        <WebSocketProvider wsInstance={ws} listeners={listeners} onError={onError} subscriptions={SUBSCRIPTIONS}>
            {children}
        </WebSocketProvider>
    );
};
