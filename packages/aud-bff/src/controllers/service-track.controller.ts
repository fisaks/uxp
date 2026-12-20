import { ServiceTrack, ServiceTrackParams, ServiceTrackSchema, ServiceTrackSearchQuery, ServiceTrackSearchSchema } from "@aud/common";
import { Route } from "@uxp/bff-common";
import { FastifyReply, FastifyRequest } from "fastify";
import path from "path";
import { serviceTrackService } from "../library/service-track.service";

const ACCESS = { target: "aud", callers: ["pic"] };

const CONTENT_TYPES: Record<string, string> = {
    ".mp3": "audio/mpeg",
    ".flac": "audio/flac",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".wav": "audio/wav",
};

/** Routes for other services of the house (PIC). Not for users: they need a service token, never the cookie. */
export class ServiceTrackController {
    @Route("get", "/service/tracks/search", { service: ACCESS, schema: ServiceTrackSearchSchema })
    search(req: FastifyRequest<{ Querystring: ServiceTrackSearchQuery }>): Promise<ServiceTrack[]> {
        return serviceTrackService.search(req.query.q, req.query.limit);
    }

    @Route("get", "/service/tracks/:id", { service: ACCESS, schema: ServiceTrackSchema })
    getTrack(req: FastifyRequest<{ Params: ServiceTrackParams }>): ServiceTrack {
        return serviceTrackService.get(req.params.id);
    }

    @Route("get", "/service/tracks/:id/file", { service: ACCESS, schema: ServiceTrackSchema })
    async getFile(req: FastifyRequest<{ Params: ServiceTrackParams }>, reply: FastifyReply) {
        const { stream, size, file } = await serviceTrackService.openFile(req.params.id);
        stream.on("error", () => reply.raw.destroy());
        reply.header("Content-Type", CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream");
        reply.header("Content-Length", size);
        reply.header("Cache-Control", "private, no-store");
        return reply.send(stream);
    }
}
