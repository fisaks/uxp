import { AppLogger } from "../utils/AppLogger";
import { SearchIndexSettings, SearchService } from "./search.service";

const SCOPED_KEY_ACTIONS = ["search", "documents.*", "indexes.create", "indexes.get", "settings.update", "tasks.get"];
/** A burst of edits is indexed once. */
const DEBOUNCE_MS = 1_000;
const MAX_HITS = 1_000;

/** The lists merged by rank: all the first hits, then all the second, and so on; a document found by several alternatives counts once, at its best rank. */
const mergeBestFirst = (lists: string[][]): string[] => {
    const seen = new Set<string>();
    const merged: string[] = [];
    for (let rank = 0; lists.some((list) => rank < list.length); rank++) {
        for (const list of lists) {
            const id = list[rank];
            if (id !== undefined && !seen.has(id)) {
                seen.add(id);
                merged.push(id);
            }
        }
    }
    return merged;
};

type SearchEnv = { url?: string; apiKey?: string; masterKey?: string };

/** Where Meilisearch is, from the environment. */
export const meiliEnv = (): SearchEnv => ({
    url: process.env.MEILI_URL || undefined,
    apiKey: process.env.MEILI_API_KEY || undefined,
    masterKey: process.env.MEILI_MASTER_KEY || undefined,
});

type LibrarySearchOptions<Doc> = {
    /** The name of the Meilisearch index. */
    index: string;
    settings: SearchIndexSettings;
    /** What the documents are, for the log: "home video clips". */
    what: string;
    /** The app, which names the scoped key: `vid` gets a key for the indexes `vid_*`. */
    app: string;
    /** The documents, which are the truth: the index is made equal to them. */
    docs: () => Doc[] | Promise<Doc[]>;
    /** The documents of these ids only, for `update`. An id that gives no document is deleted from the index. Without it `update` rebuilds everything. */
    docsFor?: (ids: string[]) => Doc[] | Promise<Doc[]>;
};

/**
 * Keeps one Meilisearch index equal to the documents of a library: the index is rebuilt in full at the start and after a change to the whole
 * library (`reindex`). A change to a few documents (`update`) only sends those, when `docsFor` is given.
 */
export class LibrarySearch<Doc extends { id: string }> {
    private search?: SearchService;
    private timer?: NodeJS.Timeout;
    private running?: Promise<void>;
    private full = false;
    /** A run failed: the index may be behind, so the next run rebuilds all of it. Unlike `full` it does not start a run by itself. */
    private stale = false;
    private readonly pending = new Set<string>();

    constructor(
        private readonly options: LibrarySearchOptions<Doc>,
        private readonly env: SearchEnv
    ) {}

    /** Creates the index. Never throws: without Meilisearch the library works, only without search. Call `reindex` when the documents are known. */
    async start() {
        const { url, masterKey } = this.env;
        if (!url) {
            AppLogger.info(undefined, { message: "[Search] MEILI_URL is not set, search is off" });
            return;
        }
        try {
            const apiKey = this.env.apiKey || (masterKey ? await this.devKey(url, masterKey) : undefined);
            const search = new SearchService({ url, apiKey });
            await search.ensureIndex(this.options.index, this.options.settings);
            this.search = search;
        } catch (error) {
            AppLogger.error(undefined, {
                message: `[Search] Could not set up the index of the ${this.options.what}, search is off`,
                error,
            });
            this.search = undefined;
        }
    }

    get available(): boolean {
        return this.search !== undefined;
    }

    /** Indexes all the documents soon; many calls close together make one run. */
    reindex() {
        if (!this.search) {
            return;
        }
        this.full = true;
        this.schedule();
    }

    /** Indexes the documents with these ids soon: they are read again, and an id that is gone is deleted. Many calls close together make one run. */
    update(ids: string[]) {
        if (!this.options.docsFor) {
            this.reindex();
            return;
        }
        if (!this.search) {
            return;
        }
        ids.forEach((id) => this.pending.add(id));
        this.schedule();
    }

    private schedule() {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.flush(), DEBOUNCE_MS);
    }

    /**
     * The ids of the documents that match the query and the filter, best match first. A query matches a document when it has all the words;
     * `a b OR c` (capital OR between spaces, or `|`) matches the documents that fit `a b` or `c`. An empty query matches all that pass the filter.
     * Throws when Meilisearch does not answer.
     */
    async find(query: string, filter?: string[]): Promise<string[]> {
        const search = this.search;
        if (!search) {
            throw new Error("Search is off");
        }
        const parts = query.split(/\s+OR\s+|\s*\|\s*/).map((part) => part.trim());
        const alternatives = parts.filter(Boolean);
        const results = await search.multiSearch<Doc>(
            (alternatives.length ? alternatives : [""]).map((q) => ({
                indexUid: this.options.index,
                q,
                filter,
                limit: MAX_HITS,
                matchingStrategy: "all" as const,
                attributesToRetrieve: ["id"],
            }))
        );
        return mergeBestFirst(results.map((result) => result.hits.map((hit) => hit.doc.id))).slice(0, MAX_HITS);
    }

    /** One run at a time: a change during a run is picked up by the next. */
    private flush(): Promise<void> {
        if (this.running) {
            return this.running;
        }
        this.running = this.run().finally(() => {
            this.running = undefined;
            if (this.full || this.pending.size > 0) {
                this.schedule();
            }
        });
        return this.running;
    }

    private run(): Promise<void> {
        if (this.full || this.stale) {
            // Everything is read, so the ids that wait are covered; those that come during the run wait for the next.
            this.full = false;
            this.stale = false;
            this.pending.clear();
            return this.index();
        }
        const ids = [...this.pending];
        this.pending.clear();
        return this.indexIds(ids);
    }

    private async index() {
        try {
            const docs = await this.options.docs();
            await this.search?.replaceDocuments(this.options.index, docs);
            AppLogger.info(undefined, { message: `[Search] Indexed ${docs.length} ${this.options.what}` });
        } catch (error) {
            this.stale = true;
            AppLogger.error(undefined, {
                message: `[Search] Could not index the ${this.options.what}, trying again at the next change`,
                error,
            });
        }
    }

    private async indexIds(ids: string[]) {
        try {
            const docs = await this.options.docsFor!(ids);
            const found = new Set(docs.map((doc) => doc.id));
            await this.search?.upsertDocuments(this.options.index, docs);
            await this.search?.deleteDocuments(
                this.options.index,
                ids.filter((id) => !found.has(id))
            );
            AppLogger.info(undefined, { message: `[Search] Updated ${ids.length} ${this.options.what}` });
        } catch (error) {
            // The index may have missed these: the next run rebuilds all of it.
            this.stale = true;
            AppLogger.error(undefined, {
                message: `[Search] Could not update the ${this.options.what}, will index all of them at the next change`,
                error,
            });
        }
    }

    /** In the dev environment the BFF holds the master key and makes the key of the app itself. In production it is given the scoped key. */
    private devKey(url: string, masterKey: string): Promise<string> {
        return new SearchService({ url, apiKey: masterKey }).ensureScopedKey({
            name: this.options.app,
            description: `${this.options.app.toUpperCase()}: search and index its own indexes`,
            indexes: [`${this.options.app}_*`],
            actions: SCOPED_KEY_ACTIONS,
        });
    }
}
