import { ScanState } from "@pic/common";
import { WebSocketAction, WebSocketDetails } from "@uxp/bff-common";
import { scanService } from "../library/scan.service";

export class LibraryHandler {
    /** Joins the connection to the scan updates. The answer is the current state, later changes come as `library_state`. */
    @WebSocketAction("library_subscribe", { authenticate: true })
    public subscribe(wsDetails: WebSocketDetails): ScanState {
        return scanService.subscribe(wsDetails.socket);
    }
}
