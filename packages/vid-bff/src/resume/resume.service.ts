import { ResumeEntry, ResumeReportRequest, ResumeState } from "@vid/common";
import { VideoServerWebSocketManager } from "../ws/VideoServerWebSocketManager";
import { movieService } from "../movie/movie.service";
import { resumeConfig } from "./resume.config";
import { ResumeStore } from "./resume-store";

/** Less than this into an item is not worth a resume: the item is started over and an older entry stays. */
const RESUME_MIN_SEC = 10;

const RESUME_TOPIC = "resume";

/** A place that is saved often (every device that plays) is told to the pages at most this often. */
const NOTIFY_DELAY_MS = 1000;

/** Where the users stopped in the films, episodes and home video clips. */
export class ResumeService {
    private readonly store = new ResumeStore(resumeConfig.file);

    private notifyTimer: ReturnType<typeof setTimeout> | undefined;

    /** Tells the pages that a place was saved, so that those of the same user on other devices ask for it again. */
    private notify() {
        if (this.notifyTimer) return;
        this.notifyTimer = setTimeout(() => {
            this.notifyTimer = undefined;
            VideoServerWebSocketManager.getInstance().broadcastToTopic(RESUME_TOPIC, {
                action: "resume_state",
                success: true,
                payload: {},
            });
        }, NOTIFY_DELAY_MS);
    }

    load(): Promise<void> {
        return this.store.load();
    }

    flush(): Promise<void> {
        return this.store.flush();
    }

    /** Notes where the user is in the item. A position at the end removes the entry, see `ResumeStore.save`. */
    report(username: string, itemId: string, { positionSec, durationSec, deviceId }: ResumeReportRequest) {
        if (positionSec >= RESUME_MIN_SEC) {
            this.noteEpisode(username, itemId);
            this.store.save(username, { itemId, positionSec, durationSec, deviceId, updatedAt: Date.now() });
            this.notify();
        }
    }

    /** The user played the item to its end: nothing to resume. */
    finished(username: string, itemId: string) {
        this.noteEpisode(username, itemId);
        this.store.delete(username, itemId);
        this.notify();
    }

    /** The user takes the item off the continue: a film or clip loses its place, a series loses the places in all its episodes. */
    remove(username: string, itemId: string) {
        const series = movieService.get(itemId)?.series;
        if (series) {
            this.store
                .list(username)
                .filter((entry) => movieService.get(entry.itemId)?.series === series)
                .forEach((entry) => this.store.delete(username, entry.itemId));
            this.store.deleteLastEpisode(username, series);
        } else {
            this.store.delete(username, itemId);
        }
        this.notify();
    }

    /** An episode that is played is the place of the user in its series. */
    private noteEpisode(username: string, itemId: string) {
        const series = movieService.get(itemId)?.series;
        if (series) {
            this.store.setLastEpisode(username, series, itemId);
        }
    }

    get(username: string, itemId: string): ResumeEntry | undefined {
        return this.store.get(username, itemId);
    }

    /** Everything the continue needs: the places in the items, the one played last first, the episode played last of each series, and the autoplay set on series. */
    state(username: string): ResumeState {
        return {
            entries: this.store.list(username),
            lastEpisodes: this.store.lastEpisodes(username),
            seriesAutoplay: this.store.seriesAutoplay(username),
            autoplayNext: this.store.autoplayNext(username),
        };
    }

    /** Sets the autoplay of the next episode on a series for the user, or null to follow the default again. */
    setSeriesAutoplay(username: string, series: string, autoplay: boolean | null) {
        this.store.setSeriesAutoplay(username, series, autoplay ?? undefined);
    }

    /** Forgets the autoplay the user has set on single series. */
    clearSeriesAutoplay(username: string) {
        this.store.clearSeriesAutoplay(username);
    }

    /** Sets the autoplay of the next episode for the series of the user that have no choice of their own. */
    setAutoplayNext(username: string, autoplay: boolean) {
        this.store.setAutoplayNext(username, autoplay);
    }
}

export const resumeService = new ResumeService();

/** Adds the socket to the ones that get `resume_state`. */
export const subscribeToResume = (socket: Parameters<VideoServerWebSocketManager["joinTopic"]>[0]) => {
    VideoServerWebSocketManager.getInstance().joinTopic(socket, RESUME_TOPIC);
    return {};
};
