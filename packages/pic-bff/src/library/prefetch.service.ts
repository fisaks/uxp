import { PrefetchState } from "@pic/common";
import { AppLogger, runBackgroundTask } from "@uxp/bff-common";
import path from "path";
import { photoRepo } from "../db/repositories";
import { AppDataSource } from "../db/typeorm.config";
import { picConfig } from "../pic.config";
import { ensureDerived } from "./derived-images";

const PARALLEL = 3;

/** Makes the thumbnails and previews of every photo ahead of time, so the first scroll through the timeline does not wait for them. */
class PrefetchService {
    private state: PrefetchState = { running: false, total: 0, done: 0, failed: 0 };

    getState(): PrefetchState {
        return { ...this.state };
    }

    start(): void {
        if (this.state.running) return;
        this.state = { running: true, total: 0, done: 0, failed: 0 };
        this.run()
            .catch((error) => AppLogger.error(undefined, { message: "Making the photo thumbnails failed", error }))
            .finally(() => {
                this.state.running = false;
            });
    }

    private async run(): Promise<void> {
        const root = picConfig.mediaRoot;
        if (!root) throw new Error("PIC_MEDIA_ROOT is not set");
        const photos = await runBackgroundTask(AppDataSource, () => photoRepo().find({ select: { relPath: true, sha256: true, rotation: true, redEye: true, adjust: true }, order: { takenAt: "DESC" } }));
        this.state.total = photos.length;
        let next = 0;
        const worker = async () => {
            while (next < photos.length) {
                const photo = photos[next++];
                try {
                    const file = path.join(root, photo.relPath);
                    await ensureDerived(file, photo.sha256, "thumb", photo);
                    await ensureDerived(file, photo.sha256, "preview", photo);
                } catch (error) {
                    this.state.failed++;
                    AppLogger.warn(undefined, { message: `No thumbnail for ${photo.relPath}`, error });
                }
                this.state.done++;
            }
        };
        await Promise.all(Array.from({ length: PARALLEL }, worker));
    }
}

export const prefetchService = new PrefetchService();
