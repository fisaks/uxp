import { UHNHealthActionPayloadRequestMap, UHNHealthActionPayloadResponseMap } from "@uhn/common";
import { ErrorHandler, WebSocketResponseListenerObj } from "@uxp/ui-lib";

export type UHNHealthWebSocketResponseListener = WebSocketResponseListenerObj<UHNHealthActionPayloadResponseMap>
export type UHNHealthErrorHandler = ErrorHandler<UHNHealthActionPayloadRequestMap, UHNHealthActionPayloadResponseMap>
