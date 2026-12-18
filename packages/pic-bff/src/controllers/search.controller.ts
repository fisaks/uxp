import { PhotoSearchQuery, PhotoSearchSchema, TimelinePhoto } from "@pic/common";
import { AppErrorV2, AppLogger, Route, UseQueryRunner } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { FastifyRequest } from "fastify";
import { photoService } from "../library/photo.service";
import { photoSearch } from "../library/photo-search";
import { normalizeDates } from "../library/search-query";

const searchUnavailable = () => new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "Search is not available" });

export class SearchController {
    /** The photos that match all the words, best match first. */
    @Route("get", "/photos/search", { authenticate: true, schema: PhotoSearchSchema })
    @UseQueryRunner()
    async search(req: FastifyRequest<{ Querystring: PhotoSearchQuery }>): Promise<TimelinePhoto[]> {
        if (!photoSearch.available) throw searchUnavailable();
        let ids: string[];
        try {
            ids = await photoSearch.find(normalizeDates(req.query.q));
        } catch (error) {
            AppLogger.error(req, { message: "[Search] The search failed", error });
            throw searchUnavailable();
        }
        return photoService.getPhotosInOrder(ids.map(Number));
    }
}
