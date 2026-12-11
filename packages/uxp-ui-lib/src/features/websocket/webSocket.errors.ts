import { ErrorCodes, ErrorDetail, WebSocketActionUnion } from "@uxp/common";

export class WebSocketTimeoutError<ActionPayloadRequestMap, ActionPayloadResponseMap> extends Error {
    action: WebSocketActionUnion<ActionPayloadRequestMap, ActionPayloadResponseMap>;
    timeoutMs: number;
    error: ErrorDetail;

    constructor(action: WebSocketActionUnion<ActionPayloadRequestMap, ActionPayloadResponseMap>, timeoutMs: number) {
        super(`WebSocket request for '${action}' timed out after ${timeoutMs}ms`);
        this.name = "WebSocketTimeoutError";
        this.action = action;
        this.error = { code: ErrorCodes.TIMEOUT };
        this.timeoutMs = timeoutMs;
    }
}

export class WebSocketError<ActionPayloadRequestMap, ActionPayloadResponseMap> extends Error {
    action: WebSocketActionUnion<ActionPayloadRequestMap, ActionPayloadResponseMap>
    error: ErrorDetail
    errorDetails?: object

    constructor(
        action: WebSocketActionUnion<ActionPayloadRequestMap, ActionPayloadResponseMap>,
        error: ErrorDetail,
        errorDetails?: object
    ) {
        super(`WebSocketError: ${error?.code}`);
        this.name = "WebSocketError";
        this.action = action;
        this.error = error;
        this.errorDetails = errorDetails;
    }
}
