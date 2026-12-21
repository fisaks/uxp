import { AppErrorV2, serviceAuthHeader } from "@uxp/bff-common";
import { AxiosUtil, ErrorCode, ErrorCodes } from "@uxp/common";
import axios from "axios";
import { open, stat } from "fs/promises";
import { picConfig } from "../../pic.config";

const CALLER = "pic";
const TARGET = "vid";
const REQUEST_TIMEOUT_MS = 15_000;
/** The page asks VID whether a clip still exists while it holds a database connection, so it does not wait long. */
const CHECK_TIMEOUT_MS = 3_000;
/** One chunk is 8 MB over loopback or the LAN. */
const CHUNK_TIMEOUT_MS = 60_000;
/** The largest chunk VID takes in one request. */
const CHUNK_BYTES = 8 * 1024 * 1024;
const POLL_INTERVAL_MS = 1_000;
/** The upload is only remuxed, so minutes at most; a longer wait is a stuck VID. */
const PROCESS_LIMIT_MS = 30 * 60_000;

/** The parts of VID's upload session and clip that are used here. */
type UploadSession = { id: string; offset: number; state: "uploading" | "queued" | "processing" | "done" | "failed" | "removed"; clipId?: string; errorCode?: string };
type ClipUpdate = { title?: string; date?: string | null; tags?: string[] };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What VID may say that is passed on as it is. Anything else (VID rejecting our token, a bug) is "VID is not usable". */
const PASS_ON: ErrorCode[] = [ErrorCodes.NOT_FOUND, ErrorCodes.NOT_READY, ErrorCodes.SYSTEM_BUSY, ErrorCodes.FILE_TOO_LARGE, ErrorCodes.SERVICE_NOT_CONFIGURED];

const toAppError = (error: unknown): AppErrorV2 => {
    if (error instanceof AppErrorV2) return error;
    const code = AxiosUtil.getErrorResponse(error).error.code as ErrorCode;
    const originalError = error instanceof Error ? error : undefined;
    if (PASS_ON.includes(code)) return new AppErrorV2({ code, message: `VID: ${code}`, originalError });
    if (code === ErrorCodes.TIMEOUT) return new AppErrorV2({ code: ErrorCodes.TIMEOUT, message: "VID did not answer in time", originalError });
    return new AppErrorV2({ code: ErrorCodes.UNREACHABLE, message: "VID could not be used", originalError });
};

export type ClipUpload = { file: string; user: string; originalName: string; date: string | null; onPercent: (percent: number) => void };

type CallOptions = { data?: unknown; params?: object; headers?: Record<string, string>; timeout?: number };

/** The home videos of the VID server, through its service routes (see "Uploads from other services" in docs/vid/upload.md). */
class VidClient {
    private baseUrl(): string {
        if (!picConfig.vidUrl) throw new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "PIC_VID_URL is not set" });
        return picConfig.vidUrl;
    }

    // The path that is signed is the one VID sees, with its `/api` base path; the query is not signed.
    private async call<T>(method: "get" | "put" | "post" | "patch" | "delete", route: string, user: string | undefined, options: CallOptions = {}): Promise<T> {
        try {
            const { data } = await axios.request<T>({
                method,
                url: this.baseUrl() + `/api${route}`,
                data: options.data,
                params: options.params,
                headers: { Authorization: serviceAuthHeader(CALLER, TARGET, method.toUpperCase(), `/api${route}`, user), ...options.headers },
                timeout: options.timeout ?? REQUEST_TIMEOUT_MS,
                maxBodyLength: Infinity,
            });
            return data;
        } catch (error) {
            throw toAppError(error);
        }
    }

    /** Sends a video in chunks and waits until VID has made the clip. A 404 while waiting means VID restarted and lost the upload. Returns the clip id. */
    async upload(req: ClipUpload): Promise<string> {
        const size = (await stat(req.file)).size;
        let session = await this.call<UploadSession>("post", "/service/uploads", req.user, { data: { sizeBytes: size, originalName: req.originalName, date: req.date } });
        const route = `/service/uploads/${encodeURIComponent(session.id)}`;
        try {
            const handle = await open(req.file, "r");
            try {
                while (session.offset < size) {
                    const length = Math.min(CHUNK_BYTES, size - session.offset);
                    const chunk = Buffer.alloc(length);
                    await handle.read(chunk, 0, length, session.offset);
                    session = await this.call<UploadSession>("put", route, req.user, {
                        data: chunk,
                        params: { offset: session.offset },
                        headers: { "Content-Type": "application/octet-stream" },
                        timeout: CHUNK_TIMEOUT_MS,
                    });
                    req.onPercent((session.offset / size) * 100);
                }
            } finally {
                await handle.close();
            }
            const limit = Date.now() + PROCESS_LIMIT_MS;
            while (session.state !== "done") {
                if (session.state === "failed" || session.state === "removed") {
                    throw new AppErrorV2({ code: ErrorCodes.UNPROCESSABLE, message: `VID could not make the clip: ${session.errorCode ?? session.state}` });
                }
                if (Date.now() > limit) throw new AppErrorV2({ code: ErrorCodes.TIMEOUT, message: "VID took too long to make the clip" });
                await sleep(POLL_INTERVAL_MS);
                session = await this.call<UploadSession>("get", route, req.user);
            }
        } catch (error) {
            await this.call("delete", route, req.user).catch(() => undefined);
            throw error;
        }
        if (!session.clipId) throw new AppErrorV2({ code: ErrorCodes.INTERNAL_SERVER_ERROR, message: "VID made a clip without an id" });
        return session.clipId;
    }

    /** Throws NOT_FOUND when the clip is gone. */
    async getClip(id: string): Promise<void> {
        await this.call("get", `/service/home-videos/clips/${encodeURIComponent(id)}`, undefined, { timeout: CHECK_TIMEOUT_MS });
    }

    async updateClip(id: string, update: ClipUpdate): Promise<void> {
        await this.call("patch", `/service/home-videos/clips/${encodeURIComponent(id)}`, undefined, { data: update });
    }

    async setPoster(id: string, sec: number): Promise<void> {
        await this.call("put", `/service/home-videos/clips/${encodeURIComponent(id)}/poster`, undefined, { data: { sec } });
    }

    async deleteClip(id: string): Promise<void> {
        await this.call("delete", `/service/home-videos/clips/${encodeURIComponent(id)}`, undefined);
    }
}

export const vidClient = new VidClient();
