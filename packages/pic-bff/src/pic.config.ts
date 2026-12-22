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
    /** The AUD server that songs for a Flashback are fetched from, e.g. http://host:3041. Without it there is no music source. */
    audUrl: process.env.PIC_AUD_URL?.replace(/\/+$/, "") || undefined,
    /** A folder of extensions that add to PIC (see "Extensions" in docs/uxp/platform-services.md). Without it none are loaded. */
    extensionsDir: process.env.PIC_EXTENSIONS_DIR || undefined,
    /** The VID server a finished Flashback is uploaded to. */
    vidUrl: process.env.PIC_VID_URL?.replace(/\/+$/, "") || undefined,
    /** Working folder of the Flashback renderer (fetched songs, chunks). Rebuildable. */
    renderDir: process.env.PIC_RENDER_DIR || path.join(process.env.PIC_CACHE_DIR || path.join(os.tmpdir(), "pic-cache"), "render"),
    timezone: process.env.PIC_TIMEZONE || "Europe/Helsinki",
};
