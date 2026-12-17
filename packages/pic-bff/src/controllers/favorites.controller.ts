import { SetFavoritesRequest, SetFavoritesSchema, TimelinePhoto } from "@pic/common";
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

    /** Hearts or un-hearts many photos at once (the selection action bar). */
    @Route("put", "/favorites", { authenticate: true, schema: SetFavoritesSchema })
    @UseQueryRunner()
    async setFavorites(req: FastifyRequest<{ Body: SetFavoritesRequest }>): Promise<void> {
        await photoService.setFavorites(req.body.photoIds, (req.user as Token).uuid, req.body.favorite);
    }
}
