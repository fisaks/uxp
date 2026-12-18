import { PhotoDateSource, ScanState } from "@pic/common";
import { AppLogger, runBackgroundTask, runBackgroundTransaction } from "@uxp/bff-common";
import { stat } from "fs/promises";
import path from "path";
import { WebSocket } from "ws";
import { AppDataSource } from "../db/typeorm.config";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { photoRepo } from "../db/repositories";
import { picConfig } from "../pic.config";
import { PicServerWebSocketManager } from "../ws/PicServerWebSocketManager";
import { resolveTakenAt } from "./date-resolver";
import { readExif } from "./exif-reader";
import { listPhotos, sha256 } from "./file-list";
import { photoSearch } from "./photo-search";

const BATCH_SIZE = 200;
const LIBRARY_TOPIC = "library";

class ScanService {
    private state: ScanState = { scanning: false, total: 0, done: 0, missing: 0 };

    getState(): ScanState {
        return { ...this.state };
    }

    /** The socket gets the scan state pushed from now on, and the current state as the answer. */
    subscribe(socket: WebSocket): ScanState {
        PicServerWebSocketManager.getInstance().joinTopic(socket, LIBRARY_TOPIC);
        return this.getState();
    }

    /** Starts a scan and answers at once; the state tells when it is done. A scan already running is left alone. */
    start(): void {
        if (this.state.scanning) return;
        this.state = { scanning: true, total: 0, done: 0, missing: 0 };
        this.publish();
        this.scan()
            .catch((error) => {
                AppLogger.error(undefined, { message: "The photo scan failed", error });
                this.state.error = error instanceof Error ? error.message : String(error);
            })
            .finally(() => {
                photoSearch.reindex();
                this.state.scanning = false;
                this.publish();
            });
    }

    private publish(): void {
        PicServerWebSocketManager.getInstance().broadcastToTopic(LIBRARY_TOPIC, { action: "library_state", success: true, payload: this.getState() });
    }

    /** New and changed files (path, size or mtime differs) are read; the rest is left as it is. Rows of vanished files are kept. Trashed photos are known too (withDeleted), so a scan neither adds them a second time nor brings them back: a saved row keeps its deletedAt. */
    private async scan(): Promise<void> {
        const root = picConfig.mediaRoot;
        if (!root) throw new Error("PIC_MEDIA_ROOT is not set");
        const onDisk = await listPhotos(root);
        const rows = await runBackgroundTask(AppDataSource, () => photoRepo().find({ select: { id: true, relPath: true, size: true, fileMtimeMs: true, takenAt: true, takenAtSource: true }, withDeleted: true }));
        const known = new Map(rows.map((p) => [p.relPath, p]));
        const onDiskSet = new Set(onDisk);
        this.state.missing = [...known.keys()].filter((relPath) => !onDiskSet.has(relPath)).length;

        const stats = new Map<string, { size: number; mtimeMs: number }>();
        const todo: string[] = [];
        for (const relPath of onDisk) {
            const { size, mtimeMs } = await stat(path.join(root, relPath));
            const old = known.get(relPath);
            if (old && old.size === size && old.fileMtimeMs === mtimeMs) continue;
            stats.set(relPath, { size, mtimeMs });
            todo.push(relPath);
        }
        this.state.total = todo.length;
        this.publish();

        for (let i = 0; i < todo.length; i += BATCH_SIZE) {
            const batch = todo.slice(i, i + BATCH_SIZE);
            const exif = await readExif(batch.map((relPath) => path.join(root, relPath)));
            const photos: PhotoEntity[] = [];
            for (const relPath of batch) {
                const full = path.join(root, relPath);
                const { size, mtimeMs } = stats.get(relPath)!;
                const info = exif.get(full);
                const { takenAt, source } = resolveTakenAt({
                    fileName: path.basename(relPath),
                    exifDateTimeOriginal: info?.dateTimeOriginal,
                    exifOffset: info?.offsetTimeOriginal,
                    mtimeMs,
                });
                const old = known.get(relPath);
                // A date set by hand stays, even if the file changed.
                const keepDate = old?.takenAtSource === "manual";
                const turned = (info?.orientation ?? 1) >= 5;
                photos.push(
                    new PhotoEntity({
                        id: known.get(relPath)?.id,
                        relPath,
                        size,
                        fileMtimeMs: mtimeMs,
                        sha256: await sha256(full),
                        mimeType: info?.mimeType ?? "application/octet-stream",
                        width: (turned ? info?.height : info?.width) ?? null,
                        height: (turned ? info?.width : info?.height) ?? null,
                        takenAt: keepDate ? old.takenAt : takenAt,
                        takenAtSource: keepDate ? "manual" : (source as PhotoDateSource),
                        cameraModel: info?.cameraModel ?? null,
                    }),
                );
            }
            // One transaction per batch: a batch is saved whole or not at all, and the next scan redoes it.
            await runBackgroundTransaction(AppDataSource, () => photoRepo().save(photos));
            this.state.done += batch.length;
            this.publish();
        }
    }
}

export const scanService = new ScanService();
