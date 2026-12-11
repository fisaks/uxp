import { useEffect } from "react";

import { WebSocketAction } from "@uxp/common";
import { UnsubscribeAction } from "./webSocket.types";
import { useWebSocketContext } from "./WebSocketContext";

export type SubscriptionOptions<ActionPayloadRequestMap, ActionPayloadResponseMap, A extends WebSocketAction<ActionPayloadRequestMap>> = {
    action: A; // e.g. "document:subscribe"
    payload: ActionPayloadRequestMap[A];
    unsubscribeAction?: UnsubscribeAction<ActionPayloadRequestMap, A>; // defaults to replacing ":subscribe" with ":unsubscribe"
};

/**
 * Subscribes while the component is mounted. The subscription is replayed after reconnects by the
 * websocket manager, and shared (ref-counted) with other placements of the same app.
 */
export function useWebSocketSubscription<ActionPayloadRequestMap, ActionPayloadResponseMap, A extends WebSocketAction<ActionPayloadRequestMap>>(
    options: SubscriptionOptions<ActionPayloadRequestMap, ActionPayloadResponseMap, A>
) {
    const { action, payload, unsubscribeAction } = options;
    const client = useWebSocketContext<ActionPayloadRequestMap, ActionPayloadResponseMap>();
    const payloadKey = JSON.stringify(payload);

    useEffect(() => {
        return client.subscribe(action, payload, unsubscribeAction);
        // payload is represented by payloadKey
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [client, action, unsubscribeAction, payloadKey]);
}
