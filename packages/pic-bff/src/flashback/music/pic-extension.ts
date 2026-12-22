import { AppErrorV2, AppLogger, loadExtensions } from "@uxp/bff-common";
import { ErrorCode } from "@uxp/common";
import path from "path";
import { MusicSource } from "./music-source";

/** What PIC offers an extension (extension API version 1). */
export type PicExtensionContext = {
    /** Adds a source the songs of a Flashback can come from. Its `id` must not be taken. */
    registerMusicSource(source: MusicSource): void;
    logger: { info(message: string): void; warn(message: string): void; error(message: string, error?: unknown): void };
    /** An error PIC knows how to show: `NOT_FOUND` from `MusicSource.get` or `fetchToFile` means the song is gone. */
    error(code: ErrorCode, message?: string): AppErrorV2;
    /** A folder of its own for the files an extension keeps; it may be deleted and made again, so only rebuildable files belong here. */
    cacheDir: string;
    env: NodeJS.ProcessEnv;
};

export const loadPicExtensions = (
    dir: string | undefined,
    renderDir: string,
    registerMusicSource: (source: MusicSource) => void
): Promise<string[]> =>
    loadExtensions<PicExtensionContext>({
        dir,
        createContext: (id) => ({
            registerMusicSource,
            logger: {
                info: (message) => AppLogger.info(undefined, { message: `[Extension ${id}] ${message}` }),
                warn: (message) => AppLogger.warn(undefined, { message: `[Extension ${id}] ${message}` }),
                error: (message, error) => AppLogger.error(undefined, { message: `[Extension ${id}] ${message}`, error }),
            },
            error: (code, message) => new AppErrorV2({ code, message }),
            cacheDir: path.join(renderDir, "ext", id),
            env: process.env,
        }),
    });
