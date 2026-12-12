import { Route } from "@uxp/bff-common";
import { VidStatus, VidSystemStatus } from "@vid/common";
import { FastifyReply } from "fastify";
import { clearAudioCache } from "../movie/audio-remux";
import { emptyTrash } from "../system/trash";
import { getSystemStatus } from "../system/system-status";
import { homeVideoService } from "../home-video/home-video.service";
import { accessSync, constants } from "fs";

/** The folder with the videos, set by VID_MEDIA_ROOT. Without it the library is empty. */
const mediaRootAvailable = (): boolean => {
    const root = process.env.VID_MEDIA_ROOT;
    if (!root) {
        return false;
    }
    try {
        accessSync(root, constants.R_OK);
        return true;
    } catch {
        return false;
    }
};

export class StatusController {
    @Route("get", "/status", { authenticate: true })
    async getStatus(): Promise<VidStatus> {
        return { mediaRootAvailable: mediaRootAvailable(), searchAvailable: homeVideoService.search.available };
    }

    @Route("get", "/system", { authenticate: true })
    async getSystem(): Promise<VidSystemStatus> {
        return getSystemStatus();
    }

    /** Removes everything in the trash for good. Admin only. */
    @Route("delete", "/system/trash", { authenticate: true, roles: ["admin"] })
    async emptyTrash(_req: unknown, reply: FastifyReply) {
        await emptyTrash();
        return reply.code(204).send();
    }

    /** Removes the audio copies that are not made or played now. They are made again when wanted. Admin only. */
    @Route("delete", "/system/audio-cache", { authenticate: true, roles: ["admin"] })
    async clearAudioCache(_req: unknown, reply: FastifyReply) {
        await clearAudioCache();
        return reply.code(204).send();
    }
}
