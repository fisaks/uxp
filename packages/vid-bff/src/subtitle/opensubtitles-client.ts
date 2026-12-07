import { SubtitleCandidate, toIso639_1 } from "@vid/common";
import axios, { AxiosError } from "axios";

const BASE_URL = "https://api.opensubtitles.com/api/v1";
const USER_AGENT = "UXP-VID v1.0";
/** The API allows 5 calls a second. The calls are this far apart: 250 ms. */
const CALL_SPACING_MS = 250;
/** How long to wait after a 429 when the answer does not say: 1 s (1 000 ms). */
const DEFAULT_RETRY_AFTER_MS = 1000;
/** A search answers 50 subtitles a page; a popular film has more. At most this many pages are read: 150 subtitles. */
const MAX_PAGES = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** `language` has three letters, as the files of the library are named. */
export type SubtitleQuery =
    | { kind: "movie"; tmdbId: number; language: string }
    | { kind: "episode"; seriesTmdbId: number; season: number; episode: number; language: string };

/** The downloads left, and when the counter is reset. It is reset at UTC midnight. */
export type DownloadQuota = { remaining: number; resetsAt: Date };

export type DownloadedSubtitle = { data: Buffer; quota: DownloadQuota };

/** Raised when the daily quota is spent. `resetsAt` is when the next download can be tried. */
export class QuotaExhaustedError extends Error {
    constructor(readonly resetsAt: Date) {
        super("OpenSubtitles download quota is spent");
    }
}

type SearchAttributes = {
    language: string;
    release?: string;
    fps?: number;
    download_count?: number;
    ratings?: number;
    hearing_impaired?: boolean;
    machine_translated?: boolean;
    ai_translated?: boolean;
    from_trusted?: boolean;
    nb_cd?: number;
    files?: { file_id: number }[];
};

type DownloadResponse = { link: string; remaining: number; reset_time_utc: string };

const nextUtcMidnight = (): Date => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
};

/** The REST API of opensubtitles.com. Searching is free, only `download` spends the quota. */
export class OpenSubtitlesClient {
    private readonly http = axios.create({
        baseURL: BASE_URL,
        timeout: 20_000,
        headers: { "Api-Key": this.apiKey, "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    private token?: string;
    /** The end of the chain of calls: each call starts when the one before it has ended and its spacing has passed. */
    private chain: Promise<unknown> = Promise.resolve();

    constructor(
        private readonly apiKey: string,
        private readonly username: string,
        private readonly password: string
    ) {}

    /** Runs the call after the ones before it, at most 5 a second. A 429 is waited out (the time the answer gives) and tried once more. */
    private throttled<T>(call: () => Promise<T>): Promise<T> {
        const run = async (): Promise<T> => {
            try {
                return await call();
            } catch (error) {
                if (error instanceof AxiosError && error.response?.status === 429) {
                    const seconds = Number(error.response.headers["ratelimit-reset"]);
                    await sleep(Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : DEFAULT_RETRY_AFTER_MS);
                    return call();
                }
                throw error;
            } finally {
                await sleep(CALL_SPACING_MS);
            }
        };
        const result = this.chain.then(run, run);
        this.chain = result.catch(() => undefined);
        return result;
    }

    private async login(): Promise<string> {
        const { data } = await this.throttled(() =>
            this.http.post<{ token: string }>("/login", { username: this.username, password: this.password })
        );
        this.token = data.token;
        return data.token;
    }

    /** A call with the login token. A rejected token (it expires) is renewed once. */
    private async authorized<T>(call: (headers: { Authorization: string }) => Promise<T>): Promise<T> {
        const run = async (token: string) => call({ Authorization: `Bearer ${token}` });
        try {
            return await run(this.token ?? (await this.login()));
        } catch (error) {
            if (error instanceof AxiosError && error.response?.status === 401) {
                return run(await this.login());
            }
            throw error;
        }
    }

    async search(query: SubtitleQuery): Promise<SubtitleCandidate[]> {
        const language = toIso639_1(query.language);
        if (!language) {
            throw new Error(`OpenSubtitles has no code for the language ${query.language}`);
        }
        const params =
            query.kind === "movie"
                ? { tmdb_id: query.tmdbId, type: "movie" }
                : { parent_tmdb_id: query.seriesTmdbId, season_number: query.season, episode_number: query.episode, type: "episode" };
        const found: { attributes: SearchAttributes }[] = [];
        for (let page = 1; page <= MAX_PAGES; page++) {
            const { data } = await this.authorized((headers) =>
                this.throttled(() =>
                    this.http.get<{ data: { attributes: SearchAttributes }[]; total_pages?: number }>("/subtitles", {
                        headers,
                        params: { ...params, languages: language, page },
                    })
                )
            );
            found.push(...data.data);
            if (page >= (data.total_pages ?? 1)) {
                break;
            }
        }
        return found.flatMap(({ attributes: a }) => {
            const fileId = a.files?.[0]?.file_id;
            return fileId === undefined
                ? []
                : [
                      {
                          fileId,
                          language: query.language,
                          release: a.release ?? "",
                          fps: a.fps ?? 0,
                          downloads: a.download_count ?? 0,
                          rating: a.ratings ?? 0,
                          hearingImpaired: a.hearing_impaired ?? false,
                          machineTranslated: (a.machine_translated ?? false) || (a.ai_translated ?? false),
                          trusted: a.from_trusted ?? false,
                          discs: Math.max(a.nb_cd ?? 1, 1),
                      },
                  ];
        });
    }

    /** Downloads left today, without spending one. */
    async quota(): Promise<DownloadQuota> {
        const { data } = await this.authorized((headers) =>
            this.throttled(() => this.http.get<{ data: { remaining_downloads: number } }>("/infos/user", { headers }))
        );
        return { remaining: data.data.remaining_downloads, resetsAt: nextUtcMidnight() };
    }

    /** Throws `QuotaExhaustedError` when the quota is spent. Downloading the same file again the same day costs nothing. */
    async download(fileId: number): Promise<DownloadedSubtitle> {
        let response: DownloadResponse;
        try {
            ({ data: response } = await this.authorized((headers) =>
                this.throttled(() => this.http.post<DownloadResponse>("/download", { file_id: fileId }, { headers }))
            ));
        } catch (error) {
            if (error instanceof AxiosError && (error.response?.status === 406 || error.response?.status === 429)) {
                const body = error.response.data as { remaining?: number; reset_time_utc?: string } | undefined;
                if (body?.remaining !== undefined && body.remaining < 0) {
                    throw new QuotaExhaustedError(body.reset_time_utc ? new Date(body.reset_time_utc) : nextUtcMidnight());
                }
            }
            throw error;
        }
        const file = await axios.get<ArrayBuffer>(response.link, { responseType: "arraybuffer", timeout: 30_000 });
        return {
            data: Buffer.from(file.data),
            quota: { remaining: response.remaining, resetsAt: new Date(response.reset_time_utc) },
        };
    }
}
