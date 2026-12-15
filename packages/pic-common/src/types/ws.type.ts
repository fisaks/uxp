import { ScanState } from "./scan.type";

export type PicActionPayloadRequestMap = {
    /** Starts the live scan progress. The response is the current state. */
    library_subscribe: Record<string, never>;
};

export type PicActionPayloadResponseMap = {
    library_subscribe: ScanState;
    /** Pushed to every connection when a scan starts, after every batch of files and when it ends. */
    library_state: ScanState;
};
