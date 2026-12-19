import os from "os";
import path from "path";
import "./env";

export const picConfig = {
    /** The folder with the photos. Without it the library is empty. */
    mediaRoot: process.env.PIC_MEDIA_ROOT || undefined,
    /** Where thumbnails and previews are kept. They can always be made again from the originals, so losing this folder costs only time. */
    cacheDir: process.env.PIC_CACHE_DIR || path.join(os.tmpdir(), "pic-cache"),
    /** Days a photo stays in the Trash before the daily clean-up deletes it for good. 0 turns the clean-up off: the Trash only grows. */
    trashRetentionDays: Number(process.env.PIC_TRASH_RETENTION_DAYS ?? 30),
    /** The health check warns when the Trash holds more than this many photos or this many bytes (PIC_TRASH_WARN_MB). */
    trashWarnCount: Number(process.env.PIC_TRASH_WARN_COUNT ?? 50),
    trashWarnBytes: Number(process.env.PIC_TRASH_WARN_MB ?? 500) * 1024 ** 2,
    /** Time zone of the camera clocks: EXIF times have no zone, so this is the zone they are read in. */
    /** How a Chromecast reaches this server: its address on the network, with the port. Without it casting is off. */
    publicBaseUrl: process.env.PIC_PUBLIC_BASE_URL?.replace(/\/+$/, "") || undefined,
    timezone: process.env.PIC_TIMEZONE || "Europe/Helsinki",
};
