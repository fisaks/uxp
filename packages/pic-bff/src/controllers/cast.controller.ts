import { CastDeviceParams, CastDeviceParamsSchema, CastDevices, CastImageParams, CastImageQuery, CastImageSchema, CastSettingsRequest, CastSettingsSchema, CastSlideshowState, CastStartRequest, CastStartSchema, TimelinePhoto } from "@pic/common";
import { AppErrorV2, Route, UseQueryRunner } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { FastifyReply, FastifyRequest } from "fastify";
import { createReadStream } from "fs";
import { castImageSigner } from "../cast/cast-image-signature";
import { castSlideshowService } from "../cast/cast-slideshow.service";
import { ensureDerived } from "../library/derived-images";
import { photoService } from "../library/photo.service";

export class CastController {
    @Route("get", "/cast/devices", { authenticate: true })
    async devices(): Promise<CastDevices> {
        return castSlideshowService.devices();
    }

    @Route("get", "/cast/slideshows", { authenticate: true })
    async slideshows(): Promise<CastSlideshowState[]> {
        return castSlideshowService.states();
    }

    @Route("post", "/cast/slideshows", { authenticate: true, schema: CastStartSchema })
    async start(req: FastifyRequest<{ Body: CastStartRequest }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.startShows(req.body);
    }

    @Route("get", "/cast/slideshows/:deviceId/photos", { authenticate: true, schema: CastDeviceParamsSchema })
    @UseQueryRunner()
    async photos(req: FastifyRequest<{ Params: CastDeviceParams }>): Promise<TimelinePhoto[]> {
        return castSlideshowService.photosOf(req.params.deviceId);
    }

    @Route("put", "/cast/slideshows/:deviceId/settings", { authenticate: true, schema: CastSettingsSchema })
    async settings(req: FastifyRequest<{ Params: CastDeviceParams; Body: CastSettingsRequest }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.configure(req.params.deviceId, req.body);
    }

    @Route("post", "/cast/slideshows/:deviceId/play", { authenticate: true, schema: CastDeviceParamsSchema })
    async play(req: FastifyRequest<{ Params: CastDeviceParams }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.command(req.params.deviceId, "play");
    }

    @Route("post", "/cast/slideshows/:deviceId/pause", { authenticate: true, schema: CastDeviceParamsSchema })
    async pause(req: FastifyRequest<{ Params: CastDeviceParams }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.command(req.params.deviceId, "pause");
    }

    @Route("post", "/cast/slideshows/:deviceId/next", { authenticate: true, schema: CastDeviceParamsSchema })
    async next(req: FastifyRequest<{ Params: CastDeviceParams }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.command(req.params.deviceId, "next");
    }

    @Route("post", "/cast/slideshows/:deviceId/previous", { authenticate: true, schema: CastDeviceParamsSchema })
    async previous(req: FastifyRequest<{ Params: CastDeviceParams }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.command(req.params.deviceId, "previous");
    }

    @Route("post", "/cast/slideshows/:deviceId/restart", { authenticate: true, schema: CastDeviceParamsSchema })
    async restart(req: FastifyRequest<{ Params: CastDeviceParams }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.command(req.params.deviceId, "restart");
    }

    @Route("post", "/cast/slideshows/:deviceId/stop", { authenticate: true, schema: CastDeviceParamsSchema })
    async stop(req: FastifyRequest<{ Params: CastDeviceParams }>): Promise<CastSlideshowState[]> {
        return castSlideshowService.command(req.params.deviceId, "stop");
    }

    /** The preview (up to 3840 px) for a Chromecast, which has no cookie: allowed by a signature made for this photo. */
    @Route("get", "/cast/image/:id", { authenticate: false, schema: CastImageSchema })
    @UseQueryRunner()
    async image(req: FastifyRequest<{ Params: CastImageParams; Querystring: CastImageQuery }>, reply: FastifyReply) {
        const { id } = req.params;
        if (!castImageSigner.isValid(String(id), req.query.exp, req.query.sig)) {
            throw new AppErrorV2({ code: ErrorCodes.FORBIDDEN, message: "The link is not valid or has expired" });
        }
        const { photo, file } = await photoService.findPhoto(id);
        const image = await ensureDerived(file, photo.sha256, "preview", photo.rotation);
        reply.header("Content-Type", "image/webp");
        reply.header("Cache-Control", "private, max-age=3600");
        return reply.send(createReadStream(image));
    }
}
