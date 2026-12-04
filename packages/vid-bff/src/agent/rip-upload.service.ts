import { AppErrorV2, AppLogger } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { RIP_UPLOAD_MAX_BYTES, RipUploadKind, RipUploadRequest, RipUploadSession, UPLOAD_CHUNK_BYTES } from "@vid/common";
import { createHash, Hash } from "crypto";
import { createReadStream, createWriteStream } from "fs";
import { mkdir, open, readdir, readFile, rm, stat, statfs, writeFile } from "fs/promises";
import path from "path";
import { Readable, Transform } from "stream";
import { pipeline } from "stream/promises";
import { limitBytes } from "../upload/limit-bytes";
import { agentConfig } from "./agent.config";
import { AgentRecord } from "./agent-store";
import { agentService } from "./agent.service";

/** What is kept about an upload beside its bytes. The agent comes from the token, never from the client. */
type RipUploadMeta = {
    id: string;
    agentId: string;
    job: string;
    title: number;
    kind: RipUploadKind;
    suffix?: string;
    sizeBytes: number;
    sha256: string;
    /** All bytes are here and the hash matched. */
    verified?: boolean;
};

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such upload", params: { resource: "upload" } });

/** The same job, title, kind and suffix give the same upload, so a stopped one is found again without the agent keeping an id. */
const uploadId = ({ job, title, kind, suffix }: Pick<RipUploadMeta, "job" | "title" | "kind" | "suffix">) =>
    createHash("sha256").update(`${job}|${title}|${kind}|${suffix ?? ""}`).digest("hex").slice(0, 16);

/** The SHA-256 of the first `length` bytes of a file, as a hash that can take more. */
const hashOfFile = async (file: string, length: number): Promise<Hash> => {
    const hash = createHash("sha256");
    if (length > 0) {
        await pipeline(createReadStream(file, { end: length - 1 }), new Transform({ transform: (chunk, _encoding, callback) => (hash.update(chunk), callback()) }));
    }
    return hash;
};

/**
 * The files the agent sends: the MP4 of an item and its WebVTT files, in chunks that can be resumed. Each upload is a `.part` file and a
 * `.json` with what the agent announced; the size of the part file is the offset. The SHA-256 the agent announced is checked when the last
 * byte is in, after the file has been flushed to the disk. A mismatch removes the upload so that the agent sends it again from the start.
 * The agent sends the subtitle files first and the MP4 last: the MP4 completes the item, and it is then checked and put in the library.
 */
class RipUploadService {
    /** The hash of the bytes written so far, by upload id. Dropped on any doubt: it is made again from the file. */
    private readonly hashes = new Map<string, { hash: Hash; offset: number }>();
    private readonly writing = new Set<string>();
    private readonly ingesting = new Set<string>();

    /** Takes away what is left from items that are gone: an upload whose bytes are not there any more. */
    async start(): Promise<void> {
        const folder = agentConfig.uploadFolder;
        if (!folder) {
            return;
        }
        await mkdir(folder, { recursive: true });
        for (const meta of await this.allMeta()) {
            if (!(await stat(this.partFile(meta.id)).catch(() => undefined))) {
                await rm(this.metaFile(meta.id), { force: true });
            }
        }
    }

    /** Starts the upload, or finds the stopped one of the same file and says where it is. */
    async create(agent: AgentRecord, request: RipUploadRequest): Promise<RipUploadSession> {
        this.folder();
        if (request.sizeBytes > RIP_UPLOAD_MAX_BYTES) {
            throw new AppErrorV2({ code: ErrorCodes.FILE_TOO_LARGE, message: "The file is larger than a rip upload allows", params: { maxBytes: RIP_UPLOAD_MAX_BYTES } });
        }
        if ((request.kind === "subtitle") !== (request.suffix !== undefined)) {
            throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "A subtitle has a suffix and an MP4 has none" });
        }
        agentService.awaitingFile(agent, request.job, request.title);
        const id = uploadId(request);
        let meta = await this.readMeta(id);
        if (meta && (meta.agentId !== agent.id || meta.sizeBytes !== request.sizeBytes || meta.sha256 !== request.sha256)) {
            await this.remove(id);
            meta = undefined;
        }
        const present = meta ? ((await stat(this.partFile(id)).catch(() => undefined))?.size ?? 0) : 0;
        if (!meta || present > meta.sizeBytes) {
            if ((await this.freeBytes()) < request.sizeBytes) {
                throw new AppErrorV2({ code: ErrorCodes.NOT_READY, message: "There is not enough free space for the upload" });
            }
            await this.remove(id);
            meta = { id, agentId: agent.id, job: request.job, title: request.title, kind: request.kind, suffix: request.suffix, sizeBytes: request.sizeBytes, sha256: request.sha256 };
            await writeFile(this.partFile(id), "");
            await writeFile(this.metaFile(id), JSON.stringify(meta));
            return { id, offset: 0, complete: false };
        }
        if (present === meta.sizeBytes) {
            // Every byte is here, from an earlier run: it still has to be checked, and the MP4 still has to be taken in hand.
            await this.complete(meta);
            return { id, offset: present, complete: true };
        }
        return { id, offset: present, complete: false };
    }

    /** Writes the chunk at the offset. The offset must be the one the server has, so a repeated or skipped chunk is refused. */
    async append(agent: AgentRecord, id: string, offset: number, body: Readable): Promise<RipUploadSession> {
        const meta = await this.readMeta(id);
        if (!meta || meta.agentId !== agent.id) {
            throw notFound();
        }
        if (this.writing.has(id) || meta.verified) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The upload is being written to or is complete" });
        }
        this.writing.add(id);
        try {
            const current = (await stat(this.partFile(id))).size;
            if (offset !== current) {
                throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The offset is not where the upload is", params: { offset: current } });
            }
            const state = await this.hashState(id, current);
            const room = Math.min(UPLOAD_CHUNK_BYTES, meta.sizeBytes - current);
            let written = 0;
            const counting = new Transform({
                transform(chunk: Buffer, _encoding, callback) {
                    state.hash.update(chunk);
                    written += chunk.length;
                    callback(null, chunk);
                },
            });
            try {
                await pipeline(body, limitBytes(room), counting, createWriteStream(this.partFile(id), { flags: "a" }));
            } catch (error) {
                // A broken request keeps what was written, but the hash has seen more than the file may hold: it is made again from the file.
                this.hashes.delete(id);
                if (error instanceof AppErrorV2) {
                    throw error;
                }
                AppLogger.warn(undefined, { message: `[RipUpload] The chunk of ${id} was not completed`, error });
                throw new AppErrorV2({ code: ErrorCodes.INTERNAL_SERVER_ERROR, message: "The chunk could not be written" });
            }
            state.offset += written;
            const now = (await stat(this.partFile(id))).size;
            if (now >= meta.sizeBytes) {
                await this.complete(meta);
                return { id, offset: now, complete: (await this.readMeta(id))?.verified === true };
            }
            return { id, offset: now, complete: false };
        } finally {
            this.writing.delete(id);
        }
    }

    /** The hash of the bytes that are in the part file, kept while the chunks come in order and made again from the file otherwise. */
    private async hashState(id: string, offset: number): Promise<{ hash: Hash; offset: number }> {
        const kept = this.hashes.get(id);
        if (kept?.offset === offset) {
            return kept;
        }
        const state = { hash: await hashOfFile(this.partFile(id), offset), offset };
        this.hashes.set(id, state);
        return state;
    }

    /** Flushes the file to the disk and compares the hash. A mismatch removes the upload. The MP4 then goes on to the library. */
    private async complete(meta: RipUploadMeta): Promise<void> {
        const part = this.partFile(meta.id);
        const handle = await open(part, "r+");
        try {
            await handle.sync();
        } finally {
            await handle.close();
        }
        const state = await this.hashState(meta.id, meta.sizeBytes);
        if (state.hash.copy().digest("hex") !== meta.sha256) {
            AppLogger.warn(undefined, { message: `[RipUpload] ${meta.id} (${meta.kind}, title ${meta.title}) does not match its hash, it is removed` });
            await this.remove(meta.id);
            throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "The file does not match its hash, send it again", params: { reason: "hash" } });
        }
        meta.verified = true;
        await writeFile(this.metaFile(meta.id), JSON.stringify(meta));
        if (meta.kind === "mp4" && !this.ingesting.has(meta.id)) {
            this.ingesting.add(meta.id);
            void this.ingest(meta).finally(() => this.ingesting.delete(meta.id));
        }
    }

    /** Hands the MP4 and the subtitle files that have arrived for its item to the library step. What was filed is cleaned away here. */
    private async ingest(mp4: RipUploadMeta): Promise<void> {
        try {
            const all = await this.allMeta();
            const subtitles = all
                .filter((meta) => meta.kind === "subtitle" && meta.verified && meta.job === mp4.job && meta.title === mp4.title)
                .map((meta) => ({ meta, suffix: meta.suffix as string }));
            const filed = await agentService.ingest(
                mp4.job,
                mp4.title,
                this.partFile(mp4.id),
                subtitles.map(({ meta, suffix }) => ({ suffix, file: this.partFile(meta.id) }))
            );
            if (filed) {
                for (const id of [mp4.id, ...subtitles.map(({ meta }) => meta.id)]) {
                    this.hashes.delete(id);
                    await rm(this.metaFile(id), { force: true });
                }
            }
        } catch (error) {
            AppLogger.warn(undefined, { message: `[RipUpload] Could not file title ${mp4.title} of job ${mp4.job}`, error });
        }
    }

    /** Drops every upload of an item: what the agent sent of it is of no use once the item is discarded or converted again. */
    async removeItem(job: string, title: number): Promise<void> {
        if (!agentConfig.uploadFolder) {
            return;
        }
        for (const meta of (await this.allMeta()).filter((candidate) => candidate.job === job && candidate.title === title)) {
            await this.remove(meta.id);
        }
    }

    private folder(): string {
        if (!agentConfig.uploadFolder) {
            throw new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "Uploads are not set up: VID_MEDIA_ROOT is missing" });
        }
        return agentConfig.uploadFolder;
    }

    private partFile = (id: string) => path.join(this.folder(), `${id}.part`);
    private metaFile = (id: string) => path.join(this.folder(), `${id}.json`);

    private async readMeta(id: string): Promise<RipUploadMeta | undefined> {
        try {
            return JSON.parse(await readFile(this.metaFile(id), "utf8")) as RipUploadMeta;
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") {
                return undefined;
            }
            throw error;
        }
    }

    private async allMeta(): Promise<RipUploadMeta[]> {
        const ids = (await readdir(this.folder())).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -".json".length));
        return (await Promise.all(ids.map((id) => this.readMeta(id)))).filter((meta): meta is RipUploadMeta => meta !== undefined);
    }

    private async remove(id: string): Promise<void> {
        this.hashes.delete(id);
        await rm(this.partFile(id), { force: true });
        await rm(this.metaFile(id), { force: true });
    }

    private async freeBytes(): Promise<number> {
        const fs = await statfs(this.folder());
        return fs.bavail * fs.bsize;
    }
}

export const ripUploadService = new RipUploadService();
