import { TimelineDay, TimelineDayParams, TimelineDayParamsSchema, TimelinePhoto } from "@pic/common";
import { AppErrorV2, Route, UseQueryRunner } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { FastifyRequest } from "fastify";
import { timelineService } from "../library/timeline.service";

export class TimelineController {
    /** Every day that has photos, newest first, with the photo count. The grid lays itself out from this alone. */
    @Route("get", "/timeline/days", { authenticate: true })
    @UseQueryRunner()
    async getDays(): Promise<TimelineDay[]> {
        return timelineService.getDays();
    }

    /** The photos of one day, oldest first. */
    @Route("get", "/timeline/days/:date", { authenticate: true, schema: TimelineDayParamsSchema })
    @UseQueryRunner()
    async getDay(req: FastifyRequest<{ Params: TimelineDayParams }>): Promise<TimelinePhoto[]> {
        const photos = await timelineService.getDay(req.params.date);
        if (!photos) throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such day", params: { resource: "day" } });
        return photos;
    }
}
