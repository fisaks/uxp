import { FLASHBACK_BACKDROP_IDS, FlashbackBackdrop, FlashbackBackdropId, FlashbackBorder, FlashbackSeason } from "./types/flashback.type";

// What can fill the area outside a Flashback's frame, which ones fit which frame, and which one the photos suggest. The drawing is in pic-bff.

export type FlashbackBackdropInfo = {
    id: FlashbackBackdropId;
    season: FlashbackSeason;
    /** Falls from above: has the "in front of the frame" option. */
    falls: boolean;
    /** Fits the rectangle frame (little room around it). */
    rectangle: boolean;
};

export const FLASHBACK_BACKDROPS: FlashbackBackdropInfo[] = [
    { id: "snow", season: "winter", falls: true, rectangle: true },
    { id: "aurora", season: "winter", falls: false, rectangle: false },
    { id: "petals", season: "spring", falls: true, rectangle: false },
    { id: "dapple", season: "summer", falls: false, rectangle: true },
    { id: "fireflies", season: "summer", falls: false, rectangle: false },
    { id: "leaves", season: "autumn", falls: true, rectangle: false },
    { id: "rain", season: "autumn", falls: false, rectangle: false },
    { id: "bokeh", season: "any", falls: false, rectangle: false },
    { id: "wall-plaster", season: "any", falls: false, rectangle: true },
    { id: "wall-green", season: "any", falls: false, rectangle: true },
    { id: "wall-stripes", season: "any", falls: false, rectangle: true },
];

export const flashbackBackdropInfo = (id: FlashbackBackdropId): FlashbackBackdropInfo => FLASHBACK_BACKDROPS.find((b) => b.id === id)!;

/**
 * The backdrop that is really used: null without a frame, and null when the backdrop does not fit the frame's shape (rectangle). `front` is forced:
 * true for snow on a rectangle (no room behind), false for the ones that do not fall. Hash, render, preview and the page all use this.
 */
export const flashbackBackdropFor = (border: FlashbackBorder | null, backdrop: FlashbackBackdrop | null | undefined): FlashbackBackdrop | null => {
    if (!border || !backdrop) return null;
    const info = FLASHBACK_BACKDROPS.find((b) => b.id === backdrop.id);
    if (!info) return null;
    const rectangle = border.shape === "rectangle";
    if (rectangle && !info.rectangle) return null;
    if (!info.falls) return { id: info.id, front: false };
    return { id: info.id, front: rectangle ? true : backdrop.front };
};

/** The name of a backdrop in a URL: `none`, or `<id>-1` (in front) / `<id>-0` (behind). */
export const flashbackBackdropKey = (backdrop: FlashbackBackdrop | null): string => (backdrop ? `${backdrop.id}-${backdrop.front ? 1 : 0}` : "none");
export const FLASHBACK_BACKDROP_KEY_PATTERN = `^(none|(${FLASHBACK_BACKDROP_IDS.join("|")})-[01])$`;

const SEASON_BY_MONTH: FlashbackSeason[] = ["winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"];
const SUGGESTED: Record<FlashbackSeason, FlashbackBackdropId> = { winter: "snow", spring: "petals", summer: "dapple", autumn: "leaves", any: "wall-plaster" };
/** One season must have at least this share of the dated photos to count as "mostly". */
const SEASON_SHARE = 0.6;

/** The season the photos are mostly from (Dec-Feb winter, Mar-May spring, Jun-Aug summer, Sep-Nov autumn), and the backdrop that goes with it. Mixed or no dates: "any" + wall-plaster. */
export const suggestBackdrop = (takenAt: (string | null | undefined)[]): { season: FlashbackSeason; id: FlashbackBackdropId } => {
    const counts = new Map<FlashbackSeason, number>();
    let dated = 0;
    for (const t of takenAt) {
        // The month as written (ISO, local time of the photo), so no time zone shifts it.
        const month = t ? Number(/^\d{4}-(\d{2})/.exec(t)?.[1]) : NaN;
        if (!(month >= 1 && month <= 12)) continue;
        const season = SEASON_BY_MONTH[month - 1];
        counts.set(season, (counts.get(season) ?? 0) + 1);
        dated++;
    }
    for (const [season, n] of counts) {
        if (dated > 0 && n / dated >= SEASON_SHARE) return { season, id: SUGGESTED[season] };
    }
    return { season: "any", id: SUGGESTED.any };
};
