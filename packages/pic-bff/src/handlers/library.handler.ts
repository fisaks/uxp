import { CastSlideshowState, FlashbackRenderState, ScanState } from "@pic/common";
import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { castSlideshowService } from "../cast/cast-slideshow.service";
import { flashbackRenderService } from "../flashback/flashback-render.service";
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

    /** The answer is the latest state of each of the user's Flashback renders, later changes are pushed to all the user's connections as `flashback_render`. */
    @WebSocketAction("flashback_subscribe", { authenticate: true })
    public subscribeFlashback(wsDetails: WebSocketDetails): FlashbackRenderState[] {
        return flashbackRenderService.statesOf(wsDetails.user!.uuid);
    }
}
