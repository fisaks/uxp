import { PhotoIdsRequest, PhotoIdsSchema, TrashContent, TrashImpact } from "@pic/common";
import { Route, UseQueryRunner } from "@uxp/bff-common";
import { FastifyRequest } from "fastify";
import { photoService } from "../library/photo.service";
import { trashService } from "../library/trash.service";

export class TrashController {
    /** The photos in the Trash, the last deleted first. */
    @Route("get", "/trash", { authenticate: true })
    @UseQueryRunner()
    async getTrash(): Promise<TrashContent> {
        return photoService.getTrash();
    }

    /** Moves photos to the Trash (the Delete button). */
    @Route("post", "/photos/trash", { authenticate: true, schema: PhotoIdsSchema })
    @UseQueryRunner()
    async trash(req: FastifyRequest<{ Body: PhotoIdsRequest }>): Promise<void> {
        await photoService.trash(req.body.photoIds);
    }

    /** What moving these photos to the Trash would take them out of: albums, tags, favorites. The UI asks before it does. */
    @Route("post", "/photos/trash-impact", { authenticate: true, schema: PhotoIdsSchema })
    @UseQueryRunner()
    async trashImpact(req: FastifyRequest<{ Body: PhotoIdsRequest }>): Promise<TrashImpact> {
        return photoService.trashImpact(req.body.photoIds);
    }

    /** Takes photos out of the Trash. */
    @Route("post", "/trash/restore", { authenticate: true, schema: PhotoIdsSchema })
    @UseQueryRunner()
    async restore(req: FastifyRequest<{ Body: PhotoIdsRequest }>): Promise<void> {
        await photoService.restore(req.body.photoIds);
    }

    /** Deletes photos that are in the Trash for good, file included (Delete now / Empty the Trash). */
    @Route("post", "/trash/purge", { authenticate: true, schema: PhotoIdsSchema })
    @UseQueryRunner()
    async purge(req: FastifyRequest<{ Body: PhotoIdsRequest }>): Promise<void> {
        await trashService.purge(req.body.photoIds);
    }
}
