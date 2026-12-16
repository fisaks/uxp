import { TimelinePhoto } from "@pic/common";
import { Route, Token, UseQueryRunner } from "@uxp/bff-common";
import { FastifyRequest } from "fastify";
import { photoService } from "../library/photo.service";

export class FavoritesController {
    /** The photos the current user has hearted, oldest first. */
    @Route("get", "/favorites", { authenticate: true })
    @UseQueryRunner()
    async getFavorites(req: FastifyRequest): Promise<TimelinePhoto[]> {
        return photoService.getFavorites((req.user as Token).uuid);
    }
}
