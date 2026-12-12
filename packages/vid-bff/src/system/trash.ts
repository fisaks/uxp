import { readdir, rm, stat } from "fs/promises";
import path from "path";
import { homeVideoConfig, TRASH_FOLDER as HOME_TRASH } from "../home-video/home-video.config";
import { movieConfig, TRASH_FOLDER as MOVIE_TRASH } from "../movie/movie.config";

/** The trash folders: one in each category folder and one with the home videos. */
const trashFolders = (): string[] => [
    ...movieConfig.categories.map((category) => movieConfig.folder(category)).filter((folder): folder is string => !!folder).map((folder) => path.join(folder, MOVIE_TRASH)),
    ...(homeVideoConfig.folder ? [path.join(homeVideoConfig.folder, HOME_TRASH)] : []),
];

const folderSize = async (folder: string): Promise<number> => {
    let total = 0;
    for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
        const file = path.join(folder, entry.name);
        total += entry.isDirectory() ? await folderSize(file) : ((await stat(file).catch(() => undefined))?.size ?? 0);
    }
    return total;
};

/** Walking the trash reads a lot of the USB drive, so the size is kept until something changes the trash (`trashChanged`) or the server restarts. */
let cached: Promise<number> | undefined;

export const trashSize = (): Promise<number> => (cached ??= Promise.all(trashFolders().map(folderSize)).then((sizes) => sizes.reduce((sum, size) => sum + size, 0)));

/** Call after something is moved into the trash or removed from it. */
export const trashChanged = (): void => {
    cached = undefined;
};

/** Removes everything in the trash for good, to free the disk. */
export const emptyTrash = async (): Promise<void> => {
    for (const folder of trashFolders()) {
        for (const name of await readdir(folder).catch(() => [])) {
            await rm(path.join(folder, name), { recursive: true, force: true });
        }
    }
    trashChanged();
};
