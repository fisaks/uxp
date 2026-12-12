import { execFile } from "child_process";
import { access, mkdir, readdir, rename, rm } from "fs/promises";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const WIDTH = 320;
/** The poster frame is taken this far into the clip, to skip a black start. */
const POSITION = 0.1;
/** A frame takes well under a second. ffmpeg is stopped after this, so a stalled drive does not leave the request waiting. */
const TIMEOUT_MS = 30_000;

/** Poster frames made by ffmpeg, kept as JPEG files in a folder. A frame that is being made is shared by the requests that want it. */
export class HomeVideoThumbnails {
    private readonly making = new Map<string, Promise<string>>();

    constructor(private readonly dir: string) {}

    /** The path of the poster frame of the clip, made first if it does not exist. `posterSec` is the place the user chose, if any. */
    get(id: string, videoFile: string, durationSeconds: number, posterSec?: number): Promise<string> {
        return this.share(id, async () => {
            const target = this.target(id);
            try {
                await access(target);
                return target;
            } catch {
                // Not made yet.
            }
            return this.render(target, videoFile, posterSec ?? Math.floor(durationSeconds * POSITION));
        });
    }

    /** Makes the poster frame of the clip again, taken at the second, over the one that is there. */
    replace(id: string, videoFile: string, sec: number): Promise<string> {
        return this.share(id, () => this.render(this.target(id), videoFile, sec));
    }

    /** The path of the frame of the clip at the whole second, made first if it does not exist. Kept next to the poster frame. */
    frame(id: string, videoFile: string, sec: number): Promise<string> {
        const target = path.join(this.dir, `${id}.f${sec}.jpg`);
        return this.share(`${id}.f${sec}`, async () => {
            try {
                await access(target);
                return target;
            } catch {
                // Not made yet.
            }
            return this.render(target, videoFile, sec);
        });
    }

    /** Removes the poster frame of the clip and its other frames, if there are any. */
    async remove(id: string): Promise<void> {
        await rm(this.target(id), { force: true });
        let names: string[] = [];
        try {
            names = await readdir(this.dir);
        } catch {
            return;
        }
        await Promise.all(names.filter((name) => name.startsWith(`${id}.f`)).map((name) => rm(path.join(this.dir, name), { force: true })));
    }

    private target(id: string): string {
        return path.join(this.dir, `${id}.jpg`);
    }

    /** One frame is made at a time for a clip: a request that comes while it is being made waits for it. A replacement waits for the one before it. */
    private share(id: string, work: () => Promise<string>): Promise<string> {
        const before = this.making.get(id);
        const promise = (before ? before.catch(() => undefined).then(work) : work()).finally(() => {
            if (this.making.get(id) === promise) {
                this.making.delete(id);
            }
        });
        this.making.set(id, promise);
        return promise;
    }

    private async render(target: string, videoFile: string, sec: number): Promise<string> {
        await mkdir(this.dir, { recursive: true });
        const temporary = `${target}.tmp.jpg`;
        // The video is anamorphic (the pixels are not square), so the width is scaled to the shape it is shown in.
        try {
            await execFileAsync(
                "ffmpeg",
                ["-v", "error", "-y", "-ss", String(sec), "-i", videoFile, "-frames:v", "1", "-vf", `scale=iw*sar:ih,setsar=1,scale=${WIDTH}:-2`, temporary],
                { timeout: TIMEOUT_MS }
            );
        } catch (error) {
            await rm(temporary, { force: true });
            throw error;
        }
        await rename(temporary, target);
        return target;
    }
}
