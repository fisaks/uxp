import { PicTrashStatus } from "@pic/common";
import { AppErrorV2, AppLogger, runBackgroundTask } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { lstat, realpath, unlink } from "fs/promises";
import path from "path";
import { In, IsNull, LessThan, Not } from "typeorm";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { photoRepo } from "../db/repositories";
import { AppDataSource } from "../db/typeorm.config";
import { picConfig } from "../pic.config";
import { derivedPath, ROTATIONS } from "./derived-images";
import { DateTime } from "luxon";

const DAY_MS = 24 * 60 * 60 * 1000;
const FIRST_RUN_DELAY_MS = 60 * 1000;

const ignoreMissing = (error: unknown) => {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
};

/** Deleting trashed photos for good: the original, its cached images and the database row (tags, albums and favorites follow the row). */
class TrashService {
    private timer?: NodeJS.Timeout;
    private purgeError: string | null = null;

    /** Size and age of the Trash and the state of the clean-up, for the health check. */
    async getStatus(): Promise<PicTrashStatus> {
        const row = await photoRepo()
            .createQueryBuilder("photo")
            .withDeleted()
            .select("COUNT(*)", "count")
            .addSelect("COALESCE(SUM(photo.size), 0)", "bytes")
            .addSelect("MIN(photo.deletedAt)", "oldest")
            .where("photo.deletedAt IS NOT NULL")
            .getRawOne<{ count: string; bytes: string; oldest: Date | null }>();
        return {
            count: Number(row?.count ?? 0),
            bytes: Number(row?.bytes ?? 0),
            oldestDeletedAt: row?.oldest ? DateTime.fromJSDate(new Date(row.oldest)).toISO() : null,
            retentionDays: picConfig.trashRetentionDays,
            warnCount: picConfig.trashWarnCount,
            warnBytes: picConfig.trashWarnBytes,
            purgeError: this.purgeError,
        };
    }

    /**
     * The file of a photo, only when it is a plain file inside the library root. A path that leaves the root, or goes through a symlink
     * (the file or a folder above it), is refused: a delete must never reach outside the library.
     */
    private async safeFile(root: string, relPath: string): Promise<string> {
        const realRoot = await realpath(root);
        const file = path.resolve(realRoot, relPath);
        const refuse = () => new AppErrorV2({ code: ErrorCodes.FORBIDDEN, message: `Refusing to delete ${relPath}: it is not a plain file inside the library`, params: { relPath } });
        if (!file.startsWith(realRoot + path.sep)) throw refuse();
        let folder: string;
        try {
            folder = await realpath(path.dirname(file));
            if (!(await lstat(file)).isFile()) throw refuse();
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return file; // already gone, nothing to protect
            throw error;
        }
        if (folder !== path.dirname(file)) throw refuse();
        return file;
    }

    /** Thumbnail and preview of a photo, unless another photo has the same content and so uses the same images. */
    private async deleteCached(photo: PhotoEntity, purging: number[]): Promise<void> {
        const shared = await photoRepo().count({ where: { sha256: photo.sha256, id: Not(In(purging)) }, withDeleted: true });
        if (shared) return;
        for (const size of ["thumb", "preview", "full"] as const) for (const turn of ROTATIONS) await unlink(derivedPath(photo.sha256, size, turn)).catch(ignoreMissing);
    }

    /**
     * Deletes these photos for good. Only photos that are in the Trash are touched, others in the list are ignored. A photo whose file
     * cannot be deleted keeps its row (so it can be tried again) and the first such error is thrown after the rest is done.
     * Returns how many photos were deleted.
     */
    async purge(photoIds: number[]): Promise<number> {
        const root = picConfig.mediaRoot;
        if (!root) throw new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "PIC_MEDIA_ROOT is not set" });
        const photos = await photoRepo().find({ withDeleted: true, where: { id: In(photoIds), deletedAt: Not(IsNull()) } });
        const done: number[] = [];
        let failure: unknown;
        for (const photo of photos) {
            try {
                const file = await this.safeFile(root, photo.relPath);
                await unlink(file).catch(ignoreMissing);
                await this.deleteCached(photo, photos.map((p) => p.id));
                await photoRepo().delete({ id: photo.id });
                done.push(photo.id);
                AppLogger.info(undefined, { message: `[Trash] Deleted ${photo.relPath} for good (photo ${photo.id}, trashed ${photo.deletedAt?.toISO()})` });
            } catch (error) {
                failure ??= error;
                AppLogger.error(undefined, { message: `[Trash] Could not delete ${photo.relPath}`, error });
            }
        }
        if (failure) throw failure;
        return done.length;
    }

    /** Deletes the photos that have been in the Trash longer than the retention. Does nothing when the retention is 0. */
    async purgeExpired(): Promise<number> {
        if (picConfig.trashRetentionDays <= 0) return 0;
        return runBackgroundTask(AppDataSource, async () => {
            const limit = DateTime.now().minus({ days: picConfig.trashRetentionDays });
            const expired = await photoRepo().find({ select: { id: true }, withDeleted: true, where: { deletedAt: LessThan(limit.toJSDate() as never) } });
            return expired.length ? this.purge(expired.map((p) => p.id)) : 0;
        });
    }

    /** Runs the clean-up a minute after the start and then every day. */
    startDailyPurge(): void {
        if (this.timer) return;
        const run = () =>
            this.purgeExpired().then(
                (count) => {
                    this.purgeError = null;
                    if (count) AppLogger.info(undefined, { message: `[Trash] Clean-up deleted ${count} photos that were over ${picConfig.trashRetentionDays} days in the Trash` });
                },
                (error) => {
                    this.purgeError = error instanceof Error ? error.message : String(error);
                    AppLogger.error(undefined, { message: "[Trash] The clean-up failed", error });
                },
            );
        setTimeout(run, FIRST_RUN_DELAY_MS).unref();
        this.timer = setInterval(run, DAY_MS);
        this.timer.unref();
    }
}

export const trashService = new TrashService();
