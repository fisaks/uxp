import { AppErrorV2, requireServiceUser, Route } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import {
    HomeVideoClip,
    HomeVideoClipParams,
    HomeVideoClipParamsSchema,
    HomeVideoClipUpdate,
    HomeVideoClipUpdateSchema,
    HomeVideoPosterRequest,
    HomeVideoPosterSchema,
    UploadChunkQuery,
    UploadChunkSchema,
    UploadCreateRequest,
    UploadCreateSchema,
    UploadParams,
    UploadParamsSchema,
    UploadSession,
} from "@vid/common";
import { FastifyReply, FastifyRequest } from "fastify";
import { Readable } from "stream";
import { homeVideoService } from "../home-video/home-video.service";
import { playlistService } from "../playlist/playlist.service";
import { uploadService } from "../upload/upload.service";

const ACCESS = { service: { target: "vid", callers: ["pic"] } };

const noSuchClip = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such clip", params: { resource: "clip" } });

/**
 * Routes for other services (a signed service token, never a user). They call the same functions as the user routes. The upload
 * routes need a user in the service token (the signed username): it is the owner of the upload and becomes `uploadedBy` of the clip.
 * The result of a finished upload is kept in memory only, so GET of it answers 404 after a restart of this server.
 */
export class ServiceHomeVideoController {
    @Route("post", "/service/uploads", { ...ACCESS, schema: UploadCreateSchema })
    async createUpload(req: FastifyRequest<{ Body: UploadCreateRequest }>): Promise<UploadSession> {
        return uploadService.create(requireServiceUser(req), req.body);
    }

    @Route("get", "/service/uploads/:id", { ...ACCESS, schema: UploadParamsSchema })
    async getUpload(req: FastifyRequest<{ Params: UploadParams }>): Promise<UploadSession> {
        return uploadService.get(requireServiceUser(req), req.params.id);
    }

    /** One chunk as the raw body (`application/octet-stream`), written at `offset`. Same limits as the user route. */
    @Route("put", "/service/uploads/:id", { ...ACCESS, schema: UploadChunkSchema })
    async putChunk(req: FastifyRequest<{ Params: UploadParams; Querystring: UploadChunkQuery }>): Promise<UploadSession> {
        return uploadService.append(requireServiceUser(req), req.params.id, req.query.offset, req.body as Readable);
    }

    /** Only the owner can abort: a service is never an admin. */
    @Route("delete", "/service/uploads/:id", { ...ACCESS, schema: UploadParamsSchema })
    async abortUpload(req: FastifyRequest<{ Params: UploadParams }>, reply: FastifyReply) {
        await uploadService.abort(requireServiceUser(req), false, req.params.id);
        return reply.code(204).send();
    }

    @Route("get", "/service/home-videos/clips/:id", { ...ACCESS, schema: HomeVideoClipParamsSchema })
    async getClip(req: FastifyRequest<{ Params: HomeVideoClipParams }>): Promise<HomeVideoClip> {
        const clip = homeVideoService.get(req.params.id);
        if (!clip) {
            throw noSuchClip();
        }
        return clip;
    }

    @Route("patch", "/service/home-videos/clips/:id", { ...ACCESS, schema: HomeVideoClipUpdateSchema })
    async updateClip(req: FastifyRequest<{ Params: HomeVideoClipParams; Body: HomeVideoClipUpdate }>): Promise<HomeVideoClip> {
        return homeVideoService.update(req.params.id, req.body);
    }

    @Route("delete", "/service/home-videos/clips/:id", { ...ACCESS, schema: HomeVideoClipParamsSchema })
    async deleteClip(req: FastifyRequest<{ Params: HomeVideoClipParams }>, reply: FastifyReply) {
        await homeVideoService.remove(req.params.id);
        playlistService.removeClip(req.params.id);
        return reply.code(204).send();
    }

    @Route("put", "/service/home-videos/clips/:id/poster", { ...ACCESS, schema: HomeVideoPosterSchema })
    async setPoster(req: FastifyRequest<{ Params: HomeVideoClipParams; Body: HomeVideoPosterRequest }>): Promise<HomeVideoClip> {
        return homeVideoService.setPoster(req.params.id, req.body.sec);
    }
}
