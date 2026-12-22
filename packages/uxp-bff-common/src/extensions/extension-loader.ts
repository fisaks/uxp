import { readdir, readFile, stat } from "fs/promises";
import path from "path";
import { AppLogger } from "../utils/AppLogger";

/** The version of the extension interface an app offers; an extension says which one it was written for. */
export const EXTENSION_API_VERSION = 1;

/** What an extension folder exports (`module.exports`, or `default`). `C` is the context the app hands out. */
export type ExtensionModule<C> = {
    apiVersion: typeof EXTENSION_API_VERSION;
    id: string;
    register(context: C): void | Promise<void>;
};

const isExtension = (mod: unknown): mod is ExtensionModule<unknown> =>
    typeof mod === "object" &&
    mod !== null &&
    typeof (mod as ExtensionModule<unknown>).id === "string" &&
    !!(mod as ExtensionModule<unknown>).id &&
    typeof (mod as ExtensionModule<unknown>).register === "function";

const log = (level: "info" | "warn", message: string, args: unknown[]) => AppLogger[level](undefined, { message, args });

/**
 * Loads the extensions of an app: every subfolder of `dir` whose package.json has a `main` is required, and its `register` is called with
 * the context `createContext(id)` makes. An extension that cannot be loaded (does not load, wrong shape or version, a repeated id, a throw
 * in `register`) is logged with its folder name and skipped, so the app always starts. No `dir` loads nothing. Returns the ids loaded.
 *
 * The code runs with the rights of the app: `dir` must be a folder the app itself cannot write to.
 */
export const loadExtensions = async <C>({ dir, createContext }: { dir?: string; createContext: (id: string) => C }): Promise<string[]> => {
    if (!dir) return [];
    let folders: string[];
    try {
        folders = (await readdir(dir)).sort();
    } catch {
        log("warn", "[Extensions] Cannot read the extensions folder %s", [dir]);
        return [];
    }

    const loaded: string[] = [];
    for (const folder of folders) {
        const root = path.join(dir, folder);
        try {
            if (!(await stat(root)).isDirectory()) continue;
            const main = await readFile(path.join(root, "package.json"), "utf8").then(
                (text) => (JSON.parse(text) as { main?: string }).main,
                () => undefined
            );
            if (!main) continue; // not an extension folder
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const exported = require(path.join(root, main));
            const mod = exported?.default ?? exported;
            if (!isExtension(mod)) throw new Error("it does not export { apiVersion, id, register }");
            if (mod.apiVersion !== EXTENSION_API_VERSION)
                throw new Error(`it is for extension API version ${mod.apiVersion}, this app offers ${EXTENSION_API_VERSION}`);
            if (loaded.includes(mod.id)) throw new Error(`the id ${mod.id} is already taken by another extension`);
            await mod.register(createContext(mod.id));
            loaded.push(mod.id);
            log("info", "[Extensions] Loaded %s from %s", [mod.id, folder]);
        } catch (error) {
            log("warn", "[Extensions] Skipped %s: %s", [folder, (error as Error).message ?? String(error)]);
        }
    }
    return loaded;
};
