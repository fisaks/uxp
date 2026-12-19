import { PrefetchState, ScanState } from "@pic/common";
import { Route } from "@uxp/bff-common";
import { prefetchService } from "../library/prefetch.service";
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

    /** Makes the thumbnails and previews of the whole library in the background. */
    @Route("post", "/library/prefetch", { authenticate: true })
    async prefetch(): Promise<void> {
        prefetchService.start();
    }

    @Route("get", "/library/prefetch", { authenticate: true })
    async getPrefetchState(): Promise<PrefetchState> {
        return prefetchService.getState();
    }
}
