import React from "react";
import { AudioAppActionPayloadRequestMap, AudioAppActionPayloadResponseMap } from "@aud/common";
import {
    OnConnectListener,
    ProviderSubscription,
    ReconnectDetails,
    ReconnectListener,
    ReconnectOverlay,
    WebSocketProvider,
} from "@uxp/ui-lib";
import { useCallback, useMemo, useState } from "react";
import { AudioAppBrowserWebSocketManager, AudioAppErrorHandler, AudioAppWebSocketResponseListener } from "./app/AudioBrowserWebSocketManager";
import { amplifierStateReceived } from "./features/amplifier/amplifierSlice";
import { chromecastStateReceived } from "./features/chromecast/chromecastSlice";
import { connectionLost, connectionReady } from "./features/connection/connectionSlice";
import { playerPositionReceived, playerStateReceived } from "./features/player/playerSlice";
import { contentChanged } from "./features/shared/requestCacheSlice";
import { useAppDispatch } from "./hooks";

// The server keeps subscriptions until the socket closes, so there is nothing to unsubscribe.
const SUBSCRIPTIONS: ProviderSubscription<AudioAppActionPayloadRequestMap>[] = [
    { action: "amplifier_subscribe", payload: {} },
    { action: "chromecast_subscribe", payload: {} },
    { action: "player_subscribe", payload: {} },
    { action: "content_subscribe", payload: {} },
];

type WebSocketConfigProps = {
    /** The overlay covers the whole screen, so the System Center panel leaves it to the page. */
    reconnectOverlay?: boolean;
    children: React.ReactNode;
};

export const WebSocketConfig: React.FC<WebSocketConfigProps> = ({ reconnectOverlay = true, children }) => {
    const dispatch = useAppDispatch();
    const [reconnectDetails, setReconnectDetails] = useState<ReconnectDetails | undefined>(undefined);
    const ws = useMemo(() => AudioAppBrowserWebSocketManager.getInstance(), []);

    const listeners: AudioAppWebSocketResponseListener = useMemo(
        () => ({
            amplifier_subscribe: (message) => {
                if (message.payload) dispatch(amplifierStateReceived(message.payload));
            },
            amplifier_state: (message) => {
                if (message.payload) dispatch(amplifierStateReceived(message.payload));
            },
            chromecast_subscribe: (message) => {
                if (message.payload) dispatch(chromecastStateReceived(message.payload));
            },
            chromecast_state: (message) => {
                if (message.payload) dispatch(chromecastStateReceived(message.payload));
            },
            player_subscribe: (message) => {
                if (message.payload) dispatch(playerStateReceived(message.payload));
            },
            library_changed: () => {
                dispatch(contentChanged("library"));
            },
            playlists_changed: () => {
                dispatch(contentChanged("playlists"));
            },
            history_changed: () => {
                dispatch(contentChanged("history"));
            },
            player_state: (message) => {
                if (message.payload) dispatch(playerStateReceived(message.payload));
            },
            player_position: (message) => {
                if (message.payload) dispatch(playerPositionReceived(message.payload.positionSec));
            },
        }),
        [dispatch]
    );

    const onError: AudioAppErrorHandler = useCallback(({ action, error, errorDetails }) => {
        console.error(`Error in WebSocket action ${action}`, error, errorDetails);
        return true;
    }, []);

    const onConnect: OnConnectListener = useCallback(() => {
        dispatch(connectionReady());
    }, [dispatch]);

    const onReconnect: ReconnectListener = useCallback(
        (details) => {
            setReconnectDetails(details);
            if (!details.connected) dispatch(connectionLost());
        },
        [dispatch]
    );

    const retry = useCallback(() => {
        ws.clearReconnectDetails();
        ws.connect();
    }, [ws]);

    return (
        <>
            {reconnectOverlay && <ReconnectOverlay details={reconnectDetails} onRetryNow={retry} />}
            <WebSocketProvider<AudioAppActionPayloadRequestMap, AudioAppActionPayloadResponseMap>
                wsInstance={ws}
                listeners={listeners}
                onError={onError}
                reconnectListener={onReconnect}
                onConnect={onConnect}
                subscriptions={SUBSCRIPTIONS}
            >
                {children}
            </WebSocketProvider>
        </>
    );
};
