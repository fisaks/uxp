import { AdjustResult, AdjustSchema, AdjustPreviewSchema, AdjustSettings, AddTagRequest, AddTagSchema, AddTagToPhotosRequest, AddTagToPhotosSchema, PhotoIdParams, PhotoIdParamsSchema, PhotoImageParams, PhotoImageParamsSchema, PhotoInfo, PhotoTag, PhotoTagParams, PhotoTagParamsSchema, RedEyeRequest, RedEyeSchema, RotatePhotosRequest, RotatePhotosSchema, SetCaptionRequest, SetCaptionSchema, SetFavoriteRequest, SetFavoriteSchema } from "@pic/common";
import { Route, Token, UseQueryRunner } from "@uxp/bff-common";
import { FastifyReply, FastifyRequest } from "fastify";
import { createReadStream } from "fs";
import { ensureDerived } from "../library/derived-images";
import { photoService } from "../library/photo.service";
import { tagService } from "../library/tag.service";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export class PhotoController {
    /** A thumbnail, a preview or (for a turned photo) the full size, made on first use. The URL carries the file hash (`?v=`), so the browser may keep the image for good. */
    @Route("get", "/photos/:id/image/:size", { authenticate: true, schema: PhotoImageParamsSchema })
    @UseQueryRunner()
    async getImage(req: FastifyRequest<{ Params: PhotoImageParams }>, reply: FastifyReply) {
        const { photo, file } = await photoService.findPhoto(req.params.id, true); // the Trash page shows trashed photos too
        reply.header("Cache-Control", `private, max-age=${ONE_YEAR_SECONDS}, immutable`);
        if (req.params.size === "full" && !photo.rotation && !photo.redEye?.length && !photo.adjust) {
            reply.header("Content-Type", photo.mimeType);
            return reply.send(createReadStream(file));
        }
        const image = await ensureDerived(file, photo.sha256, req.params.size, photo);
        reply.header("Content-Type", req.params.size === "full" ? "image/jpeg" : "image/webp");
        return reply.send(createReadStream(image));
    }

    /** Sets the brightness, contrast, warmth and sharpness of the photo (an empty body takes them away); the file is not changed. */
    @Route("put", "/photos/:id/adjust", { authenticate: true, schema: AdjustSchema })
    @UseQueryRunner()
    async setAdjust(req: FastifyRequest<{ Params: PhotoIdParams; Body: AdjustSettings }>): Promise<AdjustResult> {
        return photoService.setAdjust(req.params.id, req.body);
    }

    /** What Auto would set for the photo; nothing is saved. */
    @Route("get", "/photos/:id/adjust/auto", { authenticate: true, schema: PhotoIdParamsSchema })
    @UseQueryRunner()
    async suggestAdjust(req: FastifyRequest<{ Params: PhotoIdParams }>): Promise<AdjustSettings> {
        return photoService.suggestAdjust(req.params.id);
    }

    /** A small image with the settings in the query, to see them while a slider moves; nothing is saved or cached. */
    @Route("get", "/photos/:id/adjust/preview", { authenticate: true, schema: AdjustPreviewSchema })
    @UseQueryRunner()
    async previewAdjust(req: FastifyRequest<{ Params: PhotoIdParams; Querystring: AdjustSettings & { big?: boolean } }>, reply: FastifyReply) {
        reply.header("Cache-Control", "no-store").header("Content-Type", "image/webp");
        return reply.send(await photoService.previewAdjust(req.params.id, req.query, req.query.big));
    }

    @Route("get", "/photos/:id/info", { authenticate: true, schema: PhotoIdParamsSchema })
    @UseQueryRunner()
    async getInfo(req: FastifyRequest<{ Params: PhotoIdParams }>): Promise<PhotoInfo> {
        return photoService.getInfo(req.params.id, (req.user as Token).uuid);
    }

    @Route("put", "/photos/:id/favorite", { authenticate: true, schema: SetFavoriteSchema })
    @UseQueryRunner()
    async setFavorite(req: FastifyRequest<{ Params: PhotoIdParams; Body: SetFavoriteRequest }>): Promise<void> {
        await photoService.setFavorite(req.params.id, (req.user as Token).uuid, req.body.favorite);
    }

    /** Turns photos (the Rotate buttons); the file is not changed. */
    @Route("post", "/photos/rotate", { authenticate: true, schema: RotatePhotosSchema })
    @UseQueryRunner()
    async rotate(req: FastifyRequest<{ Body: RotatePhotosRequest }>): Promise<void> {
        await photoService.rotate(req.body.photoIds, req.body.angle);
    }

    /** Fixes the red eye at a tap in the shown photo; the file is not changed. */
    @Route("post", "/photos/:id/redeye", { authenticate: true, schema: RedEyeSchema })
    @UseQueryRunner()
    async addRedEye(req: FastifyRequest<{ Params: PhotoIdParams; Body: RedEyeRequest }>): Promise<void> {
        await photoService.addRedEye(req.params.id, req.body);
    }

    /** Takes back the last red-eye fix (undo). */
    @Route("delete", "/photos/:id/redeye/last", { authenticate: true, schema: PhotoIdParamsSchema })
    @UseQueryRunner()
    async removeLastRedEye(req: FastifyRequest<{ Params: PhotoIdParams }>): Promise<void> {
        await photoService.removeRedEye(req.params.id, false);
    }

    /** Takes back all red-eye fixes of the photo. */
    @Route("delete", "/photos/:id/redeye", { authenticate: true, schema: PhotoIdParamsSchema })
    @UseQueryRunner()
    async removeRedEye(req: FastifyRequest<{ Params: PhotoIdParams }>): Promise<void> {
        await photoService.removeRedEye(req.params.id, true);
    }

    @Route("put", "/photos/:id/caption", { authenticate: true, schema: SetCaptionSchema })
    @UseQueryRunner()
    async setCaption(req: FastifyRequest<{ Params: PhotoIdParams; Body: SetCaptionRequest }>): Promise<void> {
        await photoService.setCaption(req.params.id, req.body.caption);
    }

    @Route("post", "/photos/tags", { authenticate: true, schema: AddTagToPhotosSchema })
    @UseQueryRunner({ transactional: true })
    async addTagToPhotos(req: FastifyRequest<{ Body: AddTagToPhotosRequest }>): Promise<PhotoTag[]> {
        return tagService.addTagsToPhotos(req.body.photoIds, req.body.names);
    }

    @Route("post", "/photos/:id/tags", { authenticate: true, schema: AddTagSchema })
    @UseQueryRunner({ transactional: true })
    async addTag(req: FastifyRequest<{ Params: PhotoIdParams; Body: AddTagRequest }>): Promise<PhotoTag> {
        return tagService.addTag(req.params.id, req.body.name);
    }

    @Route("delete", "/photos/:id/tags/:tagId", { authenticate: true, schema: PhotoTagParamsSchema })
    @UseQueryRunner()
    async removeTag(req: FastifyRequest<{ Params: PhotoTagParams }>): Promise<void> {
        await tagService.removeTag(req.params.id, req.params.tagId);
    }

    /** The file as it is on disk, for zoom and download. */
    @Route("get", "/photos/:id/original", { authenticate: true, schema: PhotoIdParamsSchema })
    @UseQueryRunner()
    async getOriginal(req: FastifyRequest<{ Params: PhotoIdParams }>, reply: FastifyReply) {
        const { photo, file } = await photoService.findPhoto(req.params.id, true); // the Trash page shows trashed photos too
        reply.header("Content-Type", photo.mimeType);
        reply.header("Cache-Control", "private, max-age=86400");
        return reply.send(createReadStream(file));
    }
}
