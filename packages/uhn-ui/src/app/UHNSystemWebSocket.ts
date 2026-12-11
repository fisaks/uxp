import { UHNSystemActionPayloadRequestMap, UHNSystemActionPayloadResponseMap } from "@uhn/common";
import { ErrorHandler, useWebSocket, WebSocketResponseListenerObj } from "@uxp/ui-lib";

export type UHNSystemWebSocketResponseListener = WebSocketResponseListenerObj<UHNSystemActionPayloadResponseMap>
export type UHNSystemErrorHandler = ErrorHandler<UHNSystemActionPayloadRequestMap, UHNSystemActionPayloadResponseMap>

export const useUHNSystemWebSocket = (listeners?: UHNSystemWebSocketResponseListener, onError?: UHNSystemErrorHandler) =>
    useWebSocket<UHNSystemActionPayloadRequestMap, UHNSystemActionPayloadResponseMap>(listeners, onError);
