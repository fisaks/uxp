import { ScanState } from "@pic/common";
import { Route } from "@uxp/bff-common";
import { scanService } from "../library/scan.service";

export class LibraryController {
    /** Starts a scan of the photo folder and answers at once. The scan state tells when it is done. */
    @Route("post", "/library/scan", { authenticate: true })
    async scan(): Promise<void> {
        scanService.start();
    }

    @Route("get", "/library/scan", { authenticate: true })
    async getScanState(): Promise<ScanState> {
        return scanService.getState();
    }
}
