import { CastSlideshowState, ScanState } from "@pic/common";
import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { castSlideshowService } from "../cast/cast-slideshow.service";
import { scanService } from "../library/scan.service";

export class LibraryHandler {
    /** Joins the connection to the scan updates. The answer is the current state, later changes come as `library_state`. */
    @WebSocketAction("library_subscribe", { authenticate: true })
    public subscribe(wsDetails: WebSocketDetails): ScanState {
        return scanService.subscribe(wsDetails.socket);
    }

    /** Joins the connection to the cast updates. The answer is the slideshows now running, later changes come as `cast_state`. */
    @WebSocketAction("cast_subscribe", { authenticate: true })
    public subscribeCast(wsDetails: WebSocketDetails): CastSlideshowState[] {
        return castSlideshowService.subscribe(wsDetails.socket);
    }
}
