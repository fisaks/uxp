import { PhotoIdParams, PhotoInfo, PhotoIdParamsSchema, PhotoImageParams, PhotoImageParamsSchema } from "@pic/common";
import { AppErrorV2, Route, UseQueryRunner } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { FastifyReply, FastifyRequest } from "fastify";
import { createReadStream } from "fs";
import path from "path";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { photoRepo } from "../db/photo-repository";
import { ensureDerived } from "../library/derived-images";
import { picConfig } from "../pic.config";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such photo", params: { resource: "photo" } });

async function findPhoto(id: number): Promise<{ photo: PhotoEntity; file: string }> {
    const photo = await photoRepo().findOneBy({ id });
    if (!photo || !picConfig.mediaRoot) throw notFound();
    return { photo, file: path.join(picConfig.mediaRoot, photo.relPath) };
}

export class PhotoController {
    /** A thumbnail or preview, made on first use. The URL carries the file hash (`?v=`), so the browser may keep the image for good. */
    @Route("get", "/photos/:id/image/:size", { authenticate: true, schema: PhotoImageParamsSchema })
    @UseQueryRunner()
    async getImage(req: FastifyRequest<{ Params: PhotoImageParams }>, reply: FastifyReply) {
        const { photo, file } = await findPhoto(req.params.id);
        const image = await ensureDerived(file, photo.sha256, req.params.size);
        reply.header("Content-Type", "image/webp");
        reply.header("Cache-Control", `private, max-age=${ONE_YEAR_SECONDS}, immutable`);
        return reply.send(createReadStream(image));
    }

    @Route("get", "/photos/:id/info", { authenticate: true, schema: PhotoIdParamsSchema })
    @UseQueryRunner()
    async getInfo(req: FastifyRequest<{ Params: PhotoIdParams }>): Promise<PhotoInfo> {
        const { photo } = await findPhoto(req.params.id);
        return {
            id: photo.id,
            relPath: photo.relPath,
            takenAt: photo.takenAt.toISO()!,
            takenAtSource: photo.takenAtSource,
            cameraModel: photo.cameraModel,
            width: photo.width,
            height: photo.height,
            size: photo.size,
            mimeType: photo.mimeType,
        };
    }

    /** The file as it is on disk, for zoom and download. */
    @Route("get", "/photos/:id/original", { authenticate: true, schema: PhotoIdParamsSchema })
    @UseQueryRunner()
    async getOriginal(req: FastifyRequest<{ Params: PhotoIdParams }>, reply: FastifyReply) {
        const { photo, file } = await findPhoto(req.params.id);
        reply.header("Content-Type", photo.mimeType);
        reply.header("Cache-Control", "private, max-age=86400");
        return reply.send(createReadStream(file));
    }
}
