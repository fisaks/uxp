import { CastSlideshowState } from "./cast.type";
import { ScanState } from "./scan.type";

export type PicActionPayloadRequestMap = {
    /** Starts the live scan progress. The response is the current state. */
    library_subscribe: Record<string, never>;
    /** Starts the live cast state. The response is the slideshows now running. */
    cast_subscribe: Record<string, never>;
};

export type PicActionPayloadResponseMap = {
    library_subscribe: ScanState;
    /** Pushed to every connection when a scan starts, after every batch of files and when it ends. */
    library_state: ScanState;
    cast_subscribe: CastSlideshowState[];
    /** Pushed to every subscribed connection when a cast slideshow starts, moves, pauses or ends. */
    cast_state: CastSlideshowState[];
};
