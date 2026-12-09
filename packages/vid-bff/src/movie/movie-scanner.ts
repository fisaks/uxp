import { MOVIE_ID_PREFIX, MovieCategory } from "@vid/common";
import { createHash } from "crypto";
import { open, readdir, stat } from "fs/promises";
import path from "path";
import { VIDEO_EXTENSIONS } from "../home-video/home-video.config";
import { ProbedAudioTrack, probe } from "../home-video/home-video-scanner";
import { originOf } from "../subtitle/subtitle-cues";
import { TRASH_FOLDER } from "./movie.config";
import { ParsedEpisode, ParsedMovie, parseMovieFiles } from "./movie-name-parser";

export type ScannedItem = {
    id: string;
    category: MovieCategory;
    kind: "movie" | "episode";
    title: string;
    year: number | null;
    /** The label of the edition the file is, null for a file with no label (and for an episode). */
    edition: string | null;
    /** The file of the default edition of the film, which is this file when it is the default or when the film has one file. */
    defaultFile: string;
    series: string | null;
    season: number | null;
    episode: number | null;
    /** The path relative to the folder of the category, with `/` as separator. */
    file: string;
    /** Subtitle files next to the video, relative to the folder of the category, in the order the API numbers them. */
    subtitleFiles: string[];
    /** For each of `subtitleFiles`, the OpenSubtitles file id it was downloaded as (its header says so), null for any other. */
    subtitleOrigins: Array<number | null>;
    durationSeconds: number;
    width: number;
    height: number;
    sizeBytes: number;
    mtimeMs: number;
    /** When the scan first saw the file. A file that is rewritten (a remux, a new edition in its place) keeps it, which `mtimeMs` does not. */
    firstSeenMs: number;
    /** The audio tracks of the file, in the order of the file. */
    audioTracks: ProbedAudioTrack[];
};

/** The probe results of an item, which are kept while the file is unchanged. `firstSeenMs` is kept as long as the file is in the folder. */
type Cached = Pick<ScannedItem, "durationSeconds" | "width" | "height" | "sizeBytes" | "mtimeMs" | "audioTracks"> & Partial<Pick<ScannedItem, "firstSeenMs">>;
export type ScanCache = Map<string, Cached>;

/** The id starts with the movie prefix, so the kind of video is known from the id. */
export const itemId = (category: MovieCategory, file: string) =>
    `${MOVIE_ID_PREFIX}${createHash("sha1").update(`${category}/${file}`).digest("hex").slice(0, 16)}`;

const listFiles = async (folder: string, relative = ""): Promise<string[]> => {
    const files: string[] = [];
    for (const entry of await readdir(path.join(folder, relative), { withFileTypes: true })) {
        const child = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            if (!relative && entry.name === TRASH_FOLDER) {
                continue;
            }
            files.push(...(await listFiles(folder, child)));
        } else if (entry.isFile()) {
            files.push(child);
        }
    }
    return files;
};

/** The subtitle files of a video: the files of its folder that start with its name and end in `.vtt`. */
const subtitlesOf = (file: string, files: string[]): string[] => {
    const stem = file.slice(0, file.length - path.extname(file).length);
    return files.filter((other) => other.startsWith(`${stem}.`) && other.toLowerCase().endsWith(".vtt")).sort();
};

/** The OpenSubtitles file id a subtitle file was downloaded as, null when it has no such note or cannot be read. */
const originOfFile = async (file: string): Promise<number | null> => {
    try {
        const handle = await open(file, "r");
        try {
            const buffer = Buffer.alloc(256);
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
            return originOf(buffer.toString("utf8", 0, bytesRead)) ?? null;
        } finally {
            await handle.close();
        }
    } catch {
        return null;
    }
};

/** The items in the folder of a category. An item whose file is unchanged since `previous` (same size and time) is not probed again. */
export const scanCategory = async (category: MovieCategory, folder: string, previous: ScanCache): Promise<ScannedItem[]> => {
    const files = await listFiles(folder);
    const parsed = parseMovieFiles(
        category,
        files.filter((file) => VIDEO_EXTENSIONS.has(path.extname(file).toLowerCase()))
    );
    const found: Array<ParsedMovie | ParsedEpisode> = [...parsed.movies, ...parsed.episodes];
    const items: ScannedItem[] = [];
    for (const entry of found) {
        const { file } = entry;
        const { size, mtimeMs } = await stat(path.join(folder, file));
        const known = previous.get(`${category}/${file}`);
        const probed: Cached =
            // A cache from before the audio tracks, their titles or their codecs were probed does not have them, so the file is probed again.
            known && known.audioTracks?.every((track) => track.title !== undefined && track.codec !== undefined) && known.sizeBytes === size && known.mtimeMs === mtimeMs
                ? known
                : { ...(await probe(path.join(folder, file))), sizeBytes: size, mtimeMs };
        // A cache from before the date was kept, or a file seen the first time, takes the time of the file.
        const cached = { ...probed, firstSeenMs: known?.firstSeenMs ?? mtimeMs };
        const subtitleFiles = subtitlesOf(file, files);
        items.push({
            // The cached item can be a whole earlier item: what is read from the folders now has to win over it.
            ...cached,
            id: itemId(category, file),
            category,
            kind: entry.kind,
            title: entry.title,
            year: entry.kind === "movie" ? entry.year : null,
            edition: entry.kind === "movie" ? entry.edition : null,
            defaultFile: file,
            series: entry.kind === "episode" ? entry.series : null,
            season: entry.kind === "episode" ? entry.season : null,
            episode: entry.kind === "episode" ? entry.episode : null,
            file,
            subtitleFiles,
            subtitleOrigins: await Promise.all(subtitleFiles.map((subtitle) => originOfFile(path.join(folder, subtitle)))),
        });
    }
    markDefaultEditions(items);
    return items;
};

/**
 * Points the editions of each film at the default one: the file with no label, else the oldest. The editions of a film are the files
 * that share its title and year.
 */
export const markDefaultEditions = (items: ScannedItem[]): void => {
    const films = new Map<string, ScannedItem[]>();
    for (const item of items.filter((candidate) => candidate.kind === "movie")) {
        const key = `${item.title.toLowerCase()}|${item.year ?? ""}`;
        films.set(key, [...(films.get(key) ?? []), item]);
    }
    for (const editions of films.values()) {
        const first = [...editions].sort((a, b) => Number(a.edition !== null) - Number(b.edition !== null) || a.mtimeMs - b.mtimeMs)[0];
        for (const item of editions) {
            item.defaultFile = first.file;
        }
    }
};
