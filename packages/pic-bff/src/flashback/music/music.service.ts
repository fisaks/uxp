import { FlashbackMusicSource, FlashbackMusicTrack, FlashbackSong } from "@pic/common";
import { AppLogger } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { picConfig } from "../../pic.config";
import { AudMusicSource } from "./aud-music-source";
import { musicSources } from "./music-source";

if (picConfig.audUrl) {
    musicSources.register(new AudMusicSource(picConfig.audUrl));
}

class MusicService {
    sources(): FlashbackMusicSource[] {
        return musicSources.list();
    }

    search(source: string, q: string, limit?: number): Promise<FlashbackMusicTrack[]> {
        return musicSources.get(source).search(q, limit);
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
