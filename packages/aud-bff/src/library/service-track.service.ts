import { SEARCH_INDEX, SearchTrackDoc, ServiceTrack } from "@aud/common";
import { AppErrorV2, AppLogger } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { createReadStream, ReadStream } from "fs";
import { stat } from "fs/promises";
import { searchIndexer } from "../search/search-indexer";
import { libraryService, LibraryService } from "./library.service";

const DEFAULT_LIMIT = 20;
/** A hit that is gone since the index was made, or has no length, is left out, so a few more are asked for. */
const SPARE_HITS = 10;

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such track", params: { resource: "track" } });

/** The music tracks of the library as other services of the house (PIC) use them: no Spotify, and only tracks with a known length. */
export class ServiceTrackService {
    constructor(private readonly library: LibraryService) {}

    /** Tracks that match the words. Search is part of the library index, so without Meilisearch there is nothing to answer with. */
    async search(q: string, limit = DEFAULT_LIMIT): Promise<ServiceTrack[]> {
        const client = searchIndexer.client;
        if (!client) {
            throw new AppErrorV2({ code: ErrorCodes.SERVICE_NOT_CONFIGURED, message: "Search is not available" });
        }
        try {
            const [result] = await client.multiSearch<SearchTrackDoc>([
                { indexUid: SEARCH_INDEX.tracks, q: q.trim(), limit: limit + SPARE_HITS, matchingStrategy: "all" },
            ]);
            return result.hits
                .map(({ doc }) => this.find(doc.id))
                .filter((track): track is ServiceTrack => track !== undefined)
                .slice(0, limit);
        } catch (error) {
            AppLogger.error(undefined, { message: "[Search] The service search failed", error });
            throw new AppErrorV2({ code: ErrorCodes.NOT_READY, message: "Search is not available" });
        }
    }

    get(id: string): ServiceTrack {
        const track = this.find(id);
        if (!track) {
            throw notFound();
        }
        return track;
    }

    /** The audio file of a track, found by its id only: no path is ever taken from a request. */
    async openFile(id: string): Promise<{ stream: ReadStream; size: number; file: string }> {
        const file = this.find(id) && this.library.getTrackFile(id);
        const size = file ? await stat(file).then((info) => info.size, () => undefined) : undefined;
        if (!file || size === undefined) {
            throw notFound();
        }
        return { stream: createReadStream(file), size, file };
    }

    private find(id: string): ServiceTrack | undefined {
        const track = this.library.getTrack(id);
        if (!track || track.durationSec === undefined) {
            return undefined;
        }
        const { title, artist, albumTitle, durationSec, gainDb } = track;
        return { id: track.id, title, artist, albumTitle, durationSec, ...(gainDb ? { gainDb } : {}) };
    }
}

export const serviceTrackService = new ServiceTrackService(libraryService);
