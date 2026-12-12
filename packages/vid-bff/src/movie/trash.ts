import fs from "fs";
import path from "path";
import { trashChanged } from "../system/trash";
import { TRASH_FOLDER } from "./movie.config";

/** A file that is moved out of the library is kept in the trash for 30 days. */
const TRASH_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** Moves the file in the library and the subtitle files next to it into the trash folder of the category, and removes what has been there too long. */
export const moveToTrash = (folder: string, file: string): void => {
    const trash = path.join(folder, TRASH_FOLDER);
    fs.mkdirSync(trash, { recursive: true });
    const dir = path.join(folder, path.dirname(file));
    const stem = path.basename(file, path.extname(file));
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const now = new Date();
    const old = fs
        .readdirSync(dir)
        .filter((name) => name === path.basename(file) || (name.startsWith(`${stem}.`) && name.toLowerCase().endsWith(".vtt")));
    for (const name of old) {
        const target = path.join(trash, `${stamp}-${name}`);
        fs.renameSync(path.join(dir, name), target);
        // The time in the trash counts from now, not from when the file was written.
        fs.utimesSync(target, now, now);
    }
    for (const name of fs.readdirSync(trash)) {
        if (Date.now() - fs.statSync(path.join(trash, name)).mtimeMs > TRASH_KEEP_MS) {
            fs.rmSync(path.join(trash, name), { force: true });
        }
    }
    trashChanged();
};
