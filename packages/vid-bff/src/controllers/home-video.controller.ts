import { AppErrorV2, AppLogger, Route } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import {
    HomeVideoBookmarkAdd,
    HomeVideoBookmarkAddSchema,
    HomeVideoBookmarkParams,
    HomeVideoBookmarkParamsSchema,
    HomeVideoBookmarkRename,
    HomeVideoBookmarkRenameSchema,
    HomeVideoClip,
    HomeVideoClipParams,
    HomeVideoClipParamsSchema,
    HomeVideoClipUpdate,
    HomeVideoClipUpdateSchema,
    HomeVideoFrameQuery,
    HomeVideoFrameSchema,
    HomeVideoLabels,
    HomeVideoPosterRequest,
    HomeVideoPosterSchema,
    HomeVideoSearchQuery,
    HomeVideoSearchResult,
    HomeVideoSearchSchema,
    HomeVideoStreamLink,
    HomeVideoStreamQuery,
    HomeVideoStreamSchema,
} from "@vid/common";
import { FastifyReply, FastifyRequest } from "fastify";
import { createReadStream } from "fs";
import { homeVideoService } from "../home-video/home-video.service";
import { playlistService } from "../playlist/playlist.service";
import { sendVideoFile } from "../stream/send-video-file";
import { isValidStreamQuery, signStreamQuery } from "../stream/signed-url";

const ONE_DAY_SECONDS = 24 * 60 * 60;

const noSuchClip = () => new AppErrorV2({code: ErrorCodes.NOT_FOUND, message: "There is no such clip", params: { resource: "clip" } });
const searchUnavailable = () => new AppErrorV2({code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "Search is not available" });
const invalidLink = () => new AppErrorV2({code: ErrorCodes.FORBIDDEN, message: "The link is not valid or has expired" });

export class HomeVideoController {
    @Route("get", "/home-videos/clips", { authenticate: true })
    async getClips(): Promise<HomeVideoClip[]> {
        return homeVideoService.list();
    }

    @Route("get", "/home-videos/labels", { authenticate: true })
    async getLabels(): Promise<HomeVideoLabels> {
        return homeVideoService.labels();
    }

    /** The ids of the clips that match the words, best match first. */
    @Route("get", "/home-videos/search", { authenticate: true, schema: HomeVideoSearchSchema })
    async search(req: FastifyRequest<{ Querystring: HomeVideoSearchQuery }>): Promise<HomeVideoSearchResult> {
        if (!homeVideoService.search.available) {
            throw searchUnavailable();
        }
        try {
            return { ids: await homeVideoService.search.find(req.query.q) };
        } catch (error) {
            AppLogger.error(undefined, { message: "[Search] The search failed", error });
            throw searchUnavailable();
        }
    }

    @Route("get", "/home-videos/clips/:id", { authenticate: true, schema: HomeVideoClipParamsSchema })
    async getClip(req: FastifyRequest<{ Params: HomeVideoClipParams }>): Promise<HomeVideoClip> {
        const clip = homeVideoService.get(req.params.id);
        if (!clip) {
            throw noSuchClip();
        }
        return clip;
    }

    @Route("patch", "/home-videos/clips/:id", { authenticate: true, schema: HomeVideoClipUpdateSchema })
    async updateClip(req: FastifyRequest<{ Params: HomeVideoClipParams; Body: HomeVideoClipUpdate }>): Promise<HomeVideoClip> {
        return homeVideoService.update(req.params.id, req.body);
    }

    /** Deletes a clip that was uploaded: its file goes to the trash for 30 days. Other clips cannot be deleted. */
    @Route("delete", "/home-videos/clips/:id", { authenticate: true, schema: HomeVideoClipParamsSchema })
    async deleteClip(req: FastifyRequest<{ Params: HomeVideoClipParams }>, reply: FastifyReply) {
        await homeVideoService.remove(req.params.id);
        playlistService.removeClip(req.params.id);
        return reply.code(204).send();
    }

    /** The poster frame of a clip. Found by clip id, so no path is ever taken from the request. */
    @Route("get", "/home-videos/clips/:id/thumbnail", { authenticate: true, schema: HomeVideoClipParamsSchema })
    async getThumbnail(req: FastifyRequest<{ Params: HomeVideoClipParams }>, reply: FastifyReply) {
        const made = homeVideoService.thumbnail(req.params.id);
        if (!made) {
            throw noSuchClip();
        }
        return this.sendPoster(reply, made);
    }

    /** A frame of a clip at a second, for bookmarks and the frame strip. Made once, then kept. */
    @Route("get", "/home-videos/clips/:id/frame", { authenticate: true, schema: HomeVideoFrameSchema })
    async getFrame(req: FastifyRequest<{ Params: HomeVideoClipParams; Querystring: HomeVideoFrameQuery }>, reply: FastifyReply) {
        const made = homeVideoService.frame(req.params.id, req.query.sec);
        if (!made) {
            throw noSuchClip();
        }
        return this.sendPoster(reply, made);
    }

    /** Takes a new poster frame: at the second in the body, or at a random place when there is none. */
    @Route("put", "/home-videos/clips/:id/poster", { authenticate: true, schema: HomeVideoPosterSchema })
    async setPoster(req: FastifyRequest<{ Params: HomeVideoClipParams; Body: HomeVideoPosterRequest }>): Promise<HomeVideoClip> {
        return homeVideoService.setPoster(req.params.id, req.body.sec);
    }

    @Route("post", "/home-videos/clips/:id/bookmarks", { authenticate: true, schema: HomeVideoBookmarkAddSchema })
    async addBookmark(req: FastifyRequest<{ Params: HomeVideoClipParams; Body: HomeVideoBookmarkAdd }>): Promise<HomeVideoClip> {
        return homeVideoService.addBookmark(req.params.id, req.body.sec, req.body.name);
    }

    @Route("patch", "/home-videos/clips/:id/bookmarks/:bookmarkId", { authenticate: true, schema: HomeVideoBookmarkRenameSchema })
    async renameBookmark(req: FastifyRequest<{ Params: HomeVideoBookmarkParams; Body: HomeVideoBookmarkRename }>): Promise<HomeVideoClip> {
        return homeVideoService.renameBookmark(req.params.id, req.params.bookmarkId, req.body.name);
    }

    @Route("delete", "/home-videos/clips/:id/bookmarks/:bookmarkId", { authenticate: true, schema: HomeVideoBookmarkParamsSchema })
    async deleteBookmark(req: FastifyRequest<{ Params: HomeVideoBookmarkParams }>): Promise<HomeVideoClip> {
        return homeVideoService.deleteBookmark(req.params.id, req.params.bookmarkId);
    }

    /** The poster frame for a Chromecast, which has no cookie. Allowed by the same signature as the stream. */
    @Route("get", "/home-videos/poster/:id", { authenticate: false, schema: HomeVideoStreamSchema })
    async getSignedPoster(req: FastifyRequest<{ Params: HomeVideoClipParams; Querystring: HomeVideoStreamQuery }>, reply: FastifyReply) {
        const { id } = req.params;
        const { exp, sig } = req.query;
        if (!isValidStreamQuery(id, exp, sig)) {
            throw invalidLink();
        }
        const made = homeVideoService.thumbnail(id);
        if (!made) {
            throw noSuchClip();
        }
        return this.sendPoster(reply, made);
    }

    private async sendPoster(reply: FastifyReply, made: Promise<string>) {
        let file: string;
        try {
            file = await made;
        } catch {
            throw new AppErrorV2({code: ErrorCodes.INTERNAL_SERVER_ERROR, message: "The poster frame could not be made" });
        }
        reply.header("Content-Type", "image/jpeg");
        reply.header("Cache-Control", `private, max-age=${ONE_DAY_SECONDS}`);
        return reply.send(createReadStream(file));
    }

    /** A link to the stream that works without the cookie, for the browser player and for a Chromecast. */
    @Route("post", "/home-videos/clips/:id/stream-link", { authenticate: true, schema: HomeVideoClipParamsSchema })
    async createStreamLink(req: FastifyRequest<{ Params: HomeVideoClipParams }>): Promise<HomeVideoStreamLink> {
        const { id } = req.params;
        if (!homeVideoService.get(id)) {
            throw noSuchClip();
        }
        const { exp, sig } = signStreamQuery(id);
        return { path: `/api/home-videos/stream/${id}?exp=${exp}&sig=${sig}`, expiresAt: new Date(exp * 1000).toISOString() };
    }

    /** The video itself, with range requests so it can be seeked. Allowed by the signature, not the cookie. */
    @Route("get", "/home-videos/stream/:id", { authenticate: false, schema: HomeVideoStreamSchema })
    async stream(req: FastifyRequest<{ Params: HomeVideoClipParams; Querystring: HomeVideoStreamQuery }>, reply: FastifyReply) {
        const { id } = req.params;
        const { exp, sig } = req.query;
        if (!isValidStreamQuery(id, exp, sig)) {
            throw invalidLink();
        }
        return sendVideoFile(req, reply, homeVideoService.filePath(id));
    }
}
