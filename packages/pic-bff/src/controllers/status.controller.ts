import { Route, UseQueryRunner } from "@uxp/bff-common";
import { PicStatus } from "@pic/common";
import { accessSync, constants } from "fs";
import { timelineService } from "../library/timeline.service";
import { trashService } from "../library/trash.service";
import { picConfig } from "../pic.config";

const mediaRootAvailable = (): boolean => {
    const root = picConfig.mediaRoot;
    if (!root) {
        return false;
    }
    try {
        accessSync(root, constants.R_OK);
        return true;
    } catch {
        return false;
    }
};

export class StatusController {
    @Route("get", "/status", { authenticate: true })
    @UseQueryRunner()
    async getStatus(): Promise<PicStatus> {
        return {
            mediaRootAvailable: mediaRootAvailable(),
            guessedCount: await timelineService.countGuessed(),
            trash: await trashService.getStatus(),
        };
    }
}
