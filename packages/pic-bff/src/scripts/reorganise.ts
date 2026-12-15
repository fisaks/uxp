/**
 * Lays the library out as YYYY/YYYY_MM_DD/<file>, Undated/<old folder>/<file> for files with no EXIF or file-name date.
 *   tsx src/scripts/reorganise.ts plan <plan.tsv>      dry run: writes the plan, moves nothing
 *   tsx src/scripts/reorganise.ts apply <log.tsv>      does the moves, logs every one (from, to) to <log.tsv>
 *   tsx src/scripts/reorganise.ts revert <log.tsv>     moves every file in the log back
 * The library is found with PIC_MEDIA_ROOT. Files are renamed in place, so mtimes are kept.
 */
import { createHash } from "crypto";
import { createReadStream } from "fs";
import { appendFile, mkdir, readdir, readFile, rename, rmdir, stat, writeFile } from "fs/promises";
import path from "path";
import { picConfig } from "../pic.config";
import { resolveTakenAt } from "../library/date-resolver";
import { readExif } from "../library/exif-reader";

const PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".tif", ".tiff", ".bmp"]);

async function listPhotos(dir: string, root: string, found: string[] = []): Promise<string[]> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith(".")) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await listPhotos(full, root, found);
        else if (PHOTO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) found.push(path.relative(root, full));
    }
    return found;
}

function sha256(file: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const hash = createHash("sha256");
        createReadStream(file)
            .on("data", (chunk) => hash.update(chunk))
            .on("end", () => resolve(hash.digest("hex")))
            .on("error", reject);
    });
}

type Row = { from: string; to: string; source: string; reason: string };

async function makePlan(root: string): Promise<Row[]> {
    const relPaths = (await listPhotos(root, root)).sort();
    const exif = await readExif(relPaths.map((p) => path.join(root, p)));

    const rows: Row[] = [];
    const taken = new Map<string, string>(); // target -> from, to find name clashes
    for (const from of relPaths) {
        const full = path.join(root, from);
        const info = exif.get(full);
        const fileName = path.basename(from);
        const { takenAt, source } = resolveTakenAt({
            fileName,
            exifDateTimeOriginal: info?.dateTimeOriginal,
            exifOffset: info?.offsetTimeOriginal,
            mtimeMs: (await stat(full)).mtimeMs,
        });
        const oldFolder = path.dirname(from) === "." ? "root" : path.basename(path.dirname(from));
        let folder = source === "mtime" ? path.join("Undated", oldFolder) : path.join(takenAt.toFormat("yyyy"), takenAt.toFormat("yyyy_MM_dd"));
        let to = path.join(folder, fileName);
        let reason = to === from ? "stay" : source === "mtime" ? "undated" : "move";
        if (taken.has(to) && taken.get(to) !== from) {
            const other = taken.get(to) as string;
            const same = (await sha256(full)) === (await sha256(path.join(root, other)));
            const ext = path.extname(fileName);
            to = path.join(folder, `${path.basename(fileName, ext)}_${(await sha256(full)).slice(0, 6)}${ext}`);
            reason = same ? "CLASH-IDENTICAL" : "clash-renamed";
        }
        taken.set(to, from);
        rows.push({ from, to, source, reason });
    }

    return rows;
}

async function exists(file: string): Promise<boolean> {
    return stat(file).then(
        () => true,
        () => false,
    );
}

/** Removes the folder and then its parents while they are empty, never the root itself. */
async function removeEmptyFolders(root: string, relDir: string) {
    for (let dir = relDir; dir !== "." && dir !== ""; dir = path.dirname(dir)) {
        try {
            await rmdir(path.join(root, dir));
        } catch {
            return; // not empty (or gone)
        }
    }
}

async function move(root: string, from: string, to: string) {
    if (await exists(path.join(root, to))) throw new Error(`Target exists, stopping: ${to}`);
    await mkdir(path.dirname(path.join(root, to)), { recursive: true });
    await rename(path.join(root, from), path.join(root, to));
}

async function plan(root: string, planFile: string) {
    const rows = await makePlan(root);
    await writeFile(planFile, rows.map((r) => [r.reason, r.source, r.from, r.to].join("\t")).join("\n") + "\n");
    const count = (key: (r: Row) => string) => {
        const c: Record<string, number> = {};
        rows.forEach((r) => (c[key(r)] = (c[key(r)] ?? 0) + 1));
        return c;
    };
    console.log("files", rows.length, "by outcome", count((r) => r.reason), "by date source", count((r) => r.source));
}

async function apply(root: string, logFile: string) {
    if (await exists(logFile)) throw new Error(`Log file exists, pick a new name: ${logFile}`);
    const rows = (await makePlan(root)).filter((r) => r.from !== r.to);
    const emptied = new Set<string>();
    for (const row of rows) {
        await move(root, row.from, row.to);
        await appendFile(logFile, `${row.from}\t${row.to}\n`);
        emptied.add(path.dirname(row.from));
    }
    for (const dir of emptied) await removeEmptyFolders(root, dir);
    console.log("moved", rows.length, "files, log", logFile);
}

async function revert(root: string, logFile: string) {
    const lines = (await readFile(logFile, "utf8")).split("\n").filter(Boolean).reverse();
    const emptied = new Set<string>();
    for (const line of lines) {
        const [from, to] = line.split("\t");
        await move(root, to, from);
        emptied.add(path.dirname(to));
    }
    for (const dir of emptied) await removeEmptyFolders(root, dir);
    console.log("moved back", lines.length, "files");
}

async function main() {
    const [command, file] = process.argv.slice(2);
    const root = picConfig.mediaRoot;
    const commands: Record<string, (root: string, file: string) => Promise<void>> = { plan, apply, revert };
    if (!root || !file || !commands[command]) throw new Error("Usage: reorganise.ts plan|apply|revert <file>, needs PIC_MEDIA_ROOT");
    await commands[command](root, file);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
