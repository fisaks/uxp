import { ResumeEntry, ResumeReportRequest, ResumeState } from "@vid/common";
import { movieService } from "../movie/movie.service";
import { resumeConfig } from "./resume.config";
import { ResumeStore } from "./resume-store";

/** Less than this into an item is not worth a resume: the item is started over and an older entry stays. */
const RESUME_MIN_SEC = 10;

/** Where the users stopped in the films, episodes and home video clips. */
export class ResumeService {
    private readonly store = new ResumeStore(resumeConfig.file);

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
        }
    }

    /** The user played the item to its end: nothing to resume. */
    finished(username: string, itemId: string) {
        this.noteEpisode(username, itemId);
        this.store.delete(username, itemId);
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

    /** Everything the continue needs: the places in the items, the one played last first, and the episode played last of each series. */
    state(username: string): ResumeState {
        return { entries: this.store.list(username), lastEpisodes: this.store.lastEpisodes(username) };
    }
}

export const resumeService = new ResumeService();
