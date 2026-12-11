import { ProviderSubscription, WebSocketProvider } from "@uxp/ui-lib";
import { UHNHealthActionPayloadRequestMap, UHNHealthActionPayloadResponseMap } from "@uhn/common";
import { UHNAppBrowserWebSocketManager } from "./app/UHNAppBrowserWebSocketManager";
import { UHNHealthErrorHandler, UHNHealthWebSocketResponseListener } from "./app/UHNHealthWebSocket";

const SUBSCRIPTIONS: ProviderSubscription<UHNHealthActionPayloadRequestMap>[] = [
    { action: "uhn:subscribe", payload: { patterns: ["health/*"] } }
];

type HealthWebSocketConfig = {
    children?: React.ReactNode;
    uhnListeners: UHNHealthWebSocketResponseListener
    errorHandler: UHNHealthErrorHandler
};

export const HealthWebSocketConfig: React.FC<HealthWebSocketConfig> = ({ children, uhnListeners, errorHandler }) => {
    return <WebSocketProvider<UHNHealthActionPayloadRequestMap, UHNHealthActionPayloadResponseMap>
        wsInstance={UHNAppBrowserWebSocketManager.getInstance()}
        listeners={uhnListeners}
        onError={errorHandler}
        subscriptions={SUBSCRIPTIONS}>
        {children ? children : null}
    </WebSocketProvider>;
}
