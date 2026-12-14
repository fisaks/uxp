import "./env";

export const picConfig = {
    /** The folder with the photos. Without it the library is empty. */
    mediaRoot: process.env.PIC_MEDIA_ROOT || undefined,
    /** Time zone of the camera clocks: EXIF times have no zone, so this is the zone they are read in. */
    timezone: process.env.PIC_TIMEZONE || "Europe/Helsinki",
};
