import { ProviderSubscription, WebSocketProvider } from "@uxp/ui-lib";
import { UHNSystemActionPayloadRequestMap, UHNSystemActionPayloadResponseMap } from "@uhn/common";
import { UHNAppBrowserWebSocketManager } from "./app/UHNAppBrowserWebSocketManager";
import { UHNSystemErrorHandler, UHNSystemWebSocketResponseListener } from "./app/UHNSystemWebSocket";

const SUBSCRIPTIONS: ProviderSubscription<UHNSystemActionPayloadRequestMap>[] = [
    { action: "uhn:subscribe", payload: { patterns: ["system/*"] } }
];

type SystemWebSocketConfig = {
    children?: React.ReactNode;
    uhnListeners: UHNSystemWebSocketResponseListener
    errorHandler: UHNSystemErrorHandler
};

export const SystemWebSocketConfig: React.FC<SystemWebSocketConfig> = ({ children, uhnListeners, errorHandler }) => {
    return <WebSocketProvider<UHNSystemActionPayloadRequestMap, UHNSystemActionPayloadResponseMap>
        wsInstance={UHNAppBrowserWebSocketManager.getInstance()}
        listeners={uhnListeners}
        onError={errorHandler}
        subscriptions={SUBSCRIPTIONS}>
        {children ? children : null}
    </WebSocketProvider>;
}
