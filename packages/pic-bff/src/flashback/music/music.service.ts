import { FlashbackMusicSource, FlashbackMusicTrack, FlashbackSong } from "@pic/common";
import { AppLogger } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { mkdir, open } from "fs/promises";
import path from "path";
import { picConfig } from "../../pic.config";
import { musicPath } from "../flashback-files";
import { AudMusicSource } from "./aud-music-source";
import { musicSources } from "./music-source";
import { loadPicExtensions } from "./pic-extension";

if (picConfig.audUrl) {
    musicSources.register(new AudMusicSource(picConfig.audUrl));
}

/** What the first bytes of an audio file say it is; the cached files have no extension. */
const audioTypeOf = async (file: string): Promise<string> => {
    const handle = await open(file, "r");
    try {
        const head = Buffer.alloc(12);
        await handle.read(head, 0, 12, 0);
        if (head.toString("latin1", 0, 4) === "fLaC") return "audio/flac";
        if (head.toString("latin1", 0, 4) === "OggS") return "audio/ogg";
        if (head.toString("latin1", 4, 8) === "ftyp") return "audio/mp4";
        if (head.readUInt32BE(0) === 0x1a45dfa3) return "audio/webm";
        if (head.toString("latin1", 0, 3) === "ID3" || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return "audio/mpeg";
        return "application/octet-stream";
    } finally {
        await handle.close();
    }
};

type FetchedSong = { file: string; gainDb?: number };

class MusicService {
    /** Songs being fetched right now: a preview and a render of the same song share one download (both write the same file). */
    private readonly fetching = new Map<string, Promise<FetchedSong>>();

    sources(): FlashbackMusicSource[] {
        return musicSources.list();
    }

    search(source: string, q: string, limit?: number): Promise<FlashbackMusicTrack[]> {
        return musicSources.get(source).search(q, limit);
    }

    /** The song's audio in the music cache (fetched when it is not there yet), and the gain its source suggests. Throws NOT_FOUND when the source no longer has it. */
    ensureFile(source: string, id: string): Promise<FetchedSong> {
        const key = `${source}:${id}`;
        let running = this.fetching.get(key);
        if (!running) {
            const file = musicPath(source, id);
            running = mkdir(path.dirname(file), { recursive: true })
                .then(() => musicSources.get(source).fetchToFile(id, file))
                .then(({ gainDb }) => ({ file, gainDb }))
                .finally(() => this.fetching.delete(key));
            this.fetching.set(key, running);
        }
        return running;
    }

    /** At the start, after the built-in sources: lets the extensions in `PIC_EXTENSIONS_DIR` add music sources. */
    loadExtensions(): Promise<string[]> {
        return loadPicExtensions(picConfig.extensionsDir, picConfig.renderDir, (source) => musicSources.register(source));
    }

    audioType(file: string): Promise<string> {
        return audioTypeOf(file);
    }

    /**
     * Marks the songs the source no longer has with `missing: true`. A song id can go dead (AUD ids follow the file's path, so a renamed
     * file is a new song). A source that cannot be reached leaves its songs as they are: that is not the same as "gone".
     */
    async markMissing(songs: FlashbackSong[]): Promise<FlashbackSong[]> {
        return Promise.all(
            songs.map(async (song) => {
                try {
                    await musicSources.get(song.source).get(song.id);
                    return song;
                } catch (error) {
                    const gone = (error as { code?: string }).code === ErrorCodes.NOT_FOUND;
                    if (!gone) {
                        AppLogger.warn(undefined, { message: `[Flashback] Could not check the song ${song.source}:${song.id}`, error });
                    }
                    return gone ? { ...song, missing: true } : song;
                }
            }),
        );
    }
}

export const musicService = new MusicService();
