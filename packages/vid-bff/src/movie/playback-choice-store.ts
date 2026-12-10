import { AppLogger, SerializedJsonWriter } from "@uxp/bff-common";
import { readFile } from "fs/promises";

/** What a user has chosen for one item. `subtitle` null is "Off", undefined is never chosen. */
export type ItemChoice = { audio?: number; subtitle?: number | null };

/** What a user has chosen for all the episodes of a series, as languages. `subtitleLanguage` null is "Off", undefined is never chosen. */
export type SeriesChoice = { audioLanguage?: string; subtitleLanguage?: string | null };

/** The languages a user starts every item with, until a choice is made on the item or its series. */
export type LanguageDefaults = SeriesChoice;

/** Everything one user has chosen, what the resolution of the audio track and the subtitle reads. */
export type UserChoices = { item?: ItemChoice; series?: SeriesChoice; defaults: LanguageDefaults };

type UserPlayback = {
    /** By the path of the file in its category. */
    items: Record<string, ItemChoice>;
    /** By series name. */
    series: Record<string, SeriesChoice>;
    defaults: LanguageDefaults;
};
type PlaybackChoiceFile = { users: Record<string, UserPlayback> };

const SAVE_DELAY_MS = 500;

/** The audio track and subtitle each user has chosen, in a file so that it survives a restart. Nobody sees the choice of another user. */
export class PlaybackChoiceStore {
    private users = new Map<string, UserPlayback>();
    private timer?: NodeJS.Timeout;
    private readonly writer?: SerializedJsonWriter;
    private readable = true;

    constructor(private readonly file?: string) {
        if (file) {
            this.writer = new SerializedJsonWriter(file, (error) =>
                AppLogger.warn(undefined, { message: "Could not save the audio and subtitle choices", error })
            );
        }
    }

    /** A file that is missing is no loss: everyone starts from the defaults. A file that cannot be read is left alone, nothing is saved over it. */
    async load(): Promise<void> {
        if (!this.file) {
            return;
        }
        try {
            const { users } = JSON.parse(await readFile(this.file, "utf8")) as PlaybackChoiceFile;
            this.users = new Map(
                Object.entries(users ?? {}).map(([name, user]) => [
                    name,
                    { items: user.items ?? {}, series: user.series ?? {}, defaults: user.defaults ?? {} },
                ])
            );
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                this.readable = false;
                AppLogger.warn(undefined, { message: "Could not read the audio and subtitle choices, edits are not saved", error });
            }
        }
    }

    /** False when a choice cannot be kept, because there is nowhere to save it or the file is damaged. */
    canSave(): boolean {
        return this.readable && this.writer !== undefined;
    }

    /** The choices of the user for an item; `series` is undefined for a film. */
    choices(username: string | undefined, itemKey: string, series: string | undefined): UserChoices {
        const user = username ? this.users.get(username) : undefined;
        return { item: user?.items[itemKey], series: series ? user?.series[series] : undefined, defaults: user?.defaults ?? {} };
    }

    defaults(username: string): LanguageDefaults {
        return { ...this.users.get(username)?.defaults };
    }

    /** Only the fields that are given change. */
    setItem(username: string, itemKey: string, change: ItemChoice) {
        const { items } = this.user(username);
        items[itemKey] = { ...items[itemKey], ...change };
        this.scheduleSave();
    }

    setSeries(username: string, series: string, change: SeriesChoice) {
        const { series: all } = this.user(username);
        all[series] = { ...all[series], ...change };
        this.scheduleSave();
    }

    setDefaults(username: string, change: LanguageDefaults) {
        const user = this.user(username);
        user.defaults = { ...user.defaults, ...change };
        this.scheduleSave();
    }

    /** Forgets the audio or the subtitle the user has chosen on items and series, so that the defaults apply everywhere again. */
    clear(username: string, kind: "audio" | "subtitle") {
        const user = this.users.get(username);
        if (!user) {
            return;
        }
        for (const choice of [...Object.values(user.items), ...Object.values(user.series)]) {
            if (kind === "audio") {
                delete (choice as ItemChoice).audio;
                delete (choice as SeriesChoice).audioLanguage;
            } else {
                delete (choice as ItemChoice).subtitle;
                delete (choice as SeriesChoice).subtitleLanguage;
            }
        }
        this.scheduleSave();
    }

    private user(username: string): UserPlayback {
        let user = this.users.get(username);
        if (!user) {
            user = { items: {}, series: {}, defaults: {} };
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
        if (!this.timer || !this.writer) {
            return;
        }
        clearTimeout(this.timer);
        this.timer = undefined;
        await this.writer.write({ users: Object.fromEntries(this.users) } satisfies PlaybackChoiceFile);
    }
}
