import { FlashbackMusicSource, FlashbackMusicTrack } from "@pic/common";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";

/** A place songs can come from. The Flashback code only ever talks to this, never to a particular source. */
export type MusicSource = {
    id: string;
    label: string;
    search(q: string, limit?: number): Promise<FlashbackMusicTrack[]>;
    /** Throws NOT_FOUND when the source no longer has the song. */
    get(id: string): Promise<FlashbackMusicTrack>;
    /** Puts the song's audio in `dest` (a file that is already there with the right size is reused) and returns the size. */
    fetchToFile(id: string, dest: string): Promise<number>;
};

const sources = new Map<string, MusicSource>();

export const musicSources = {
    register(source: MusicSource): void {
        sources.set(source.id, source);
    },
    list(): FlashbackMusicSource[] {
        return [...sources.values()].map(({ id, label }) => ({ id, label }));
    },
    get(id: string): MusicSource {
        const source = sources.get(id);
        if (!source) {
            throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such music source", params: { resource: "music source" } });
        }
        return source;
    },
};
