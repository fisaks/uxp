import { FlashbackMusicTrack } from "@pic/common";
import { AppErrorV2, serviceAuthHeader } from "@uxp/bff-common";
import { AxiosUtil, ErrorCode, ErrorCodes } from "@uxp/common";
import axios from "axios";
import { createWriteStream } from "fs";
import { mkdir, rename, rm, stat } from "fs/promises";
import path from "path";
import { pipeline } from "stream/promises";
import { MusicSource } from "./music-source";

const SOURCE_ID = "aud";
const CALLER = "pic";
const TARGET = "aud";
/** AUD answers in well under a second; a Pi that does not is down or busy. */
const REQUEST_TIMEOUT_MS = 10_000;
/** A song is a few MB over the LAN; the timeout is for no data at all, not for the whole download. */
const DOWNLOAD_IDLE_TIMEOUT_MS = 30_000;
/** What AUD may say that is passed on as it is. Anything else (an AUD that rejects our token, a bug) is "AUD is not usable" for the user. */
const PASS_ON: ErrorCode[] = [ErrorCodes.NOT_FOUND, ErrorCodes.SERVICE_NOT_CONFIGURED, ErrorCodes.NOT_READY];

type AudTrack = Omit<FlashbackMusicTrack, "source">;

const withSource = (track: AudTrack): FlashbackMusicTrack => ({ source: SOURCE_ID, ...track });

const toAppError = (error: unknown): AppErrorV2 => {
    if (error instanceof AppErrorV2) return error;
    const response = AxiosUtil.getErrorResponse(error);
    const code = response.error.code as ErrorCode;
    const originalError = error instanceof Error ? error : undefined;
    if (PASS_ON.includes(code)) {
        return new AppErrorV2({ code, message: `AUD: ${code}`, originalError });
    }
    if (code === ErrorCodes.TIMEOUT) {
        return new AppErrorV2({ code: ErrorCodes.TIMEOUT, message: "AUD did not answer in time", originalError });
    }
    return new AppErrorV2({ code: ErrorCodes.UNREACHABLE, message: "AUD could not be used", originalError });
};

/** The music library of the AUD server, through its service routes (see "Routes for other services" in docs/aud/library.md). */
export class AudMusicSource implements MusicSource {
    readonly id = SOURCE_ID;
    readonly label = "AUD";

    constructor(private readonly baseUrl: string) {}

    // The path that is signed is the one AUD sees, with its `/api` base path.
    private headers(method: string, route: string) {
        return { Authorization: serviceAuthHeader(CALLER, TARGET, method, `/api${route}`) };
    }

    async search(q: string, limit?: number): Promise<FlashbackMusicTrack[]> {
        const route = "/service/tracks/search";
        try {
            const { data } = await axios.get<AudTrack[]>(this.baseUrl + `/api${route}`, {
                params: { q, ...(limit ? { limit } : {}) },
                headers: this.headers("GET", route),
                timeout: REQUEST_TIMEOUT_MS,
            });
            return data.map(withSource);
        } catch (error) {
            throw toAppError(error);
        }
    }

    async get(id: string): Promise<FlashbackMusicTrack> {
        const route = `/service/tracks/${encodeURIComponent(id)}`;
        try {
            const { data } = await axios.get<AudTrack>(this.baseUrl + `/api${route}`, {
                headers: this.headers("GET", route),
                timeout: REQUEST_TIMEOUT_MS,
            });
            return withSource(data);
        } catch (error) {
            throw toAppError(error);
        }
    }

    async fetchToFile(id: string, dest: string): Promise<{ sizeBytes: number }> {
        const route = `/service/tracks/${encodeURIComponent(id)}/file`;
        try {
            const response = await axios.get(this.baseUrl + `/api${route}`, {
                headers: this.headers("GET", route),
                responseType: "stream",
                timeout: DOWNLOAD_IDLE_TIMEOUT_MS,
            });
            const expected = Number(response.headers["content-length"]);
            const existing = await stat(dest).then((info) => info.size, () => undefined);
            if (existing !== undefined && existing === expected) {
                // Already fetched: the file has the size AUD says, so the bytes are not downloaded again.
                response.data.destroy();
                return { sizeBytes: existing };
            }
            await mkdir(path.dirname(dest), { recursive: true });
            const part = `${dest}.part`;
            try {
                await pipeline(response.data, createWriteStream(part));
                const size = (await stat(part)).size;
                if (Number.isFinite(expected) && size !== expected) {
                    throw new AppErrorV2({ code: ErrorCodes.UNREACHABLE, message: "The song was only partly fetched from AUD" });
                }
                await rename(part, dest);
                return { sizeBytes: size };
            } catch (error) {
                await rm(part, { force: true });
                throw error;
            }
        } catch (error) {
            throw toAppError(error);
        }
    }
}
