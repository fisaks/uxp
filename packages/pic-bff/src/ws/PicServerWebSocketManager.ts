import { ServerWebSocketManager } from "@uxp/bff-common";
import { PicActionPayloadRequestMap, PicActionPayloadResponseMap } from "@pic/common";

export class PicServerWebSocketManager extends ServerWebSocketManager<PicActionPayloadRequestMap, PicActionPayloadResponseMap> {
    private static instance: PicServerWebSocketManager | null = null;

    private constructor() {
        super();
    }

    static getInstance(): PicServerWebSocketManager {
        return this.instance ?? (this.instance = new PicServerWebSocketManager());
    }
}
