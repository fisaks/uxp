import { ResumeEntry, RESUME_FINISHED_SHARE } from "@vid/common";
import { AppLogger, SerializedJsonWriter } from "@uxp/bff-common";
import { readFile } from "fs/promises";

type UserResume = {
    entries: Record<string, ResumeEntry>;
    /** Autoplay of the next episode set on a series, by series key. A series that is not here follows the default of the user. */
    seriesAutoplay: Record<string, boolean>;
    /** The default of the user for the autoplay of the next episode. Not here means on. */
    autoplayNext?: boolean;
    /** The episode played last in each series, by series name. It stays when the episode is finished and its entry is gone, so that a continue goes on with the next. */
    lastEpisode: Record<string, string>;
};
type ResumeFile = { users: Record<string, UserResume> };

const SAVE_DELAY_MS = 500;

/** Where each user stopped in the films and episodes, and the autoplay set per series, in a file so that it survives a restart. */
export class ResumeStore {
    private users = new Map<string, UserResume>();
    private timer?: NodeJS.Timeout;
    private readonly writer: SerializedJsonWriter;

    constructor(private readonly file: string) {
        this.writer = new SerializedJsonWriter(file, (error) =>
            AppLogger.warn(undefined, { message: "Could not save the resume positions", error })
        );
    }

    /** A file that is missing or damaged is no loss: everyone starts from the beginning. */
    async load(): Promise<void> {
        try {
            const { users } = JSON.parse(await readFile(this.file, "utf8")) as ResumeFile;
            this.users = new Map(
                Object.entries(users ?? {}).map(([name, user]) => [
                    name,
                    { ...user, seriesAutoplay: user.seriesAutoplay ?? {}, lastEpisode: user.lastEpisode ?? {} },
                ])
            );
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                AppLogger.warn(undefined, { message: "Could not read the resume positions, starting empty", error });
            }
        }
    }

    get(username: string, itemId: string): ResumeEntry | undefined {
        return this.users.get(username)?.entries[itemId];
    }

    /** The entries of the user, the one played last first. */
    list(username: string): ResumeEntry[] {
        return Object.values(this.users.get(username)?.entries ?? {}).sort((a, b) => b.updatedAt - a.updatedAt);
    }

    /** Keeps the position, or removes the entry when the item is watched to the end. */
    save(username: string, entry: ResumeEntry) {
        if (entry.durationSec > 0 && entry.positionSec / entry.durationSec >= RESUME_FINISHED_SHARE) {
            this.delete(username, entry.itemId);
            return;
        }
        this.user(username).entries[entry.itemId] = entry;
        this.scheduleSave();
    }

    delete(username: string, itemId: string) {
        const entries = this.users.get(username)?.entries;
        if (entries && itemId in entries) {
            delete entries[itemId];
            this.scheduleSave();
        }
    }

    /** Forgets the episode played last in a series, so a continue has nothing to go on with. */
    deleteLastEpisode(username: string, series: string) {
        const { lastEpisode } = this.user(username);
        if (series in lastEpisode) {
            delete lastEpisode[series];
            this.scheduleSave();
        }
    }

    /** The place of the user in each series: the episode played last, by series name. */
    lastEpisodes(username: string): Record<string, string> {
        return { ...this.users.get(username)?.lastEpisode };
    }

    setLastEpisode(username: string, series: string, itemId: string) {
        this.user(username).lastEpisode[series] = itemId;
        this.scheduleSave();
    }

    /** The autoplay the user has set on series, by series name. */
    seriesAutoplay(username: string): Record<string, boolean> {
        return { ...this.users.get(username)?.seriesAutoplay };
    }

    /** `undefined` goes back to the default of the user. */
    setSeriesAutoplay(username: string, seriesKey: string, autoplay: boolean | undefined) {
        const { seriesAutoplay } = this.user(username);
        if (autoplay === undefined) {
            delete seriesAutoplay[seriesKey];
        } else {
            seriesAutoplay[seriesKey] = autoplay;
        }
        this.scheduleSave();
    }

    /** The default of the user for the autoplay of the next episode, on until the user turns it off. */
    autoplayNext(username: string): boolean {
        return this.users.get(username)?.autoplayNext ?? true;
    }

    setAutoplayNext(username: string, autoplay: boolean) {
        this.user(username).autoplayNext = autoplay;
        this.scheduleSave();
    }

    /** Forgets the autoplay set on single series, so that the default of the user applies to all. */
    clearSeriesAutoplay(username: string) {
        const user = this.users.get(username);
        if (user) {
            user.seriesAutoplay = {};
            this.scheduleSave();
        }
    }

    private user(username: string): UserResume {
        let user = this.users.get(username);
        if (!user) {
            user = { entries: {}, seriesAutoplay: {}, lastEpisode: {} };
            this.users.set(username, user);
        }
        return user;
    }

    private scheduleSave() {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), SAVE_DELAY_MS);
    }

    /** Saves at once what has not been saved yet. */
    async flush(): Promise<void> {
        if (!this.timer) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = undefined;
        await this.writer.write({ users: Object.fromEntries(this.users) } satisfies ResumeFile);
    }
}
