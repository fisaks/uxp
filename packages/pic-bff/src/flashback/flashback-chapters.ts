import { FlashbackCard } from "@pic/common";
import { DateTime } from "luxon";

/** What the chapter rules need to know about a photo of the Flashback. */
export type ChapterPhoto = { itemId: number; takenAt: DateTime; albumIds: number[] };

/** The items of the Flashback in order; a card is only a marker (a chapter that has a card in front of it is left alone). */
export type ChapterItem = { itemId: number; photo: ChapterPhoto | null };

/** How finely the dates divide the Flashback: by year, by month or by day (events). */
export type Granularity = "year" | "month" | "day";

export type ChapterContext = {
    /** BCP 47 tag of the user's language; the month names and their grammar come from Intl. */
    locale: string;
    granularity: Granularity;
    albumNames: Map<number, string>;
};

/** `beforeItemId` null: at the end. */
export type ChapterSuggestion = { beforeItemId: number | null; card: FlashbackCard };

/** A chapter is made of at least this many photos, smaller ones join a neighbour. */
const MIN_CHAPTER_PHOTOS = 4;
/** No more than one chapter card per this many photos on average. */
const PHOTOS_PER_CHAPTER = 6;
/** A longer pause than this between two photos (in the order they have) starts a new chapter, when the days decide. */
const EVENT_GAP_HOURS = 6;
/** The share of a chapter's photos that must be in one album for the album name to be the title. */
const ALBUM_SHARE = 0.7;

const YEARS_FOR_YEAR_CHAPTERS = 2;
const MONTHS_FOR_MONTH_CHAPTERS = 2;

/** Year chapters for a Flashback over more than two years, month chapters over more than two months, else days. */
export const chooseGranularity = (photos: ChapterPhoto[]): Granularity => {
    if (photos.length < 2) return "day";
    const times = photos.map((p) => p.takenAt.toMillis());
    const first = DateTime.fromMillis(Math.min(...times));
    const last = DateTime.fromMillis(Math.max(...times));
    if (last.diff(first, "years").years > YEARS_FOR_YEAR_CHAPTERS) return "year";
    if (last.diff(first, "months").months > MONTHS_FOR_MONTH_CHAPTERS) return "month";
    return "day";
};

const periodKey = (t: DateTime, g: Granularity): string => (g === "year" ? `${t.year}` : g === "month" ? `${t.year}-${t.month}` : t.toISODate()!);

/** Splits the photos (in the order they have) into chapters. */
const splitChapters = (photos: ChapterPhoto[], g: Granularity): ChapterPhoto[][] => {
    const chapters: ChapterPhoto[][] = [];
    photos.forEach((p, i) => {
        const prev = photos[i - 1];
        const newChapter =
            !prev ||
            (g === "day"
                ? Math.abs(p.takenAt.diff(prev.takenAt, "hours").hours) > EVENT_GAP_HOURS
                : periodKey(p.takenAt, g) !== periodKey(prev.takenAt, g));
        if (newChapter) chapters.push([p]);
        else chapters[chapters.length - 1].push(p);
    });
    return chapters;
};

/** Joins the smallest chapter with its smaller neighbour until none is too small and there are not too many. */
const mergeSmall = (chapters: ChapterPhoto[][], photoCount: number): ChapterPhoto[][] => {
    const result = chapters.map((c) => [...c]);
    const maxChapters = Math.max(1, Math.floor(photoCount / PHOTOS_PER_CHAPTER));
    while (result.length > 1) {
        let smallest = 0;
        result.forEach((c, i) => {
            if (c.length < result[smallest].length) smallest = i;
        });
        if (result[smallest].length >= MIN_CHAPTER_PHOTOS && result.length <= maxChapters) break;
        const left = result[smallest - 1];
        const right = result[smallest + 1];
        const into = !left ? smallest + 1 : !right ? smallest - 1 : left.length <= right.length ? smallest - 1 : smallest + 1;
        const [from, to] = into < smallest ? [smallest, into] : [into, smallest];
        // `to` is the earlier chapter: it takes the later one in.
        result[to].push(...result[from]);
        result.splice(from, 1);
    }
    return result;
};

const capitalise = (s: string) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/** A date in the user's language, with the grammar of the language (Intl presets, not format tokens). The first letter is a capital for a title. */
const formatDate = (t: DateTime, g: Granularity, locale: string): string => {
    const at = t.setLocale(locale);
    if (g === "year") return `${t.year}`;
    if (g === "month") return capitalise(at.toLocaleString({ month: "long", year: "numeric" }));
    return capitalise(at.toLocaleString({ day: "numeric", month: "long", year: "numeric" }));
};

const monthName = (t: DateTime, locale: string) => capitalise(t.setLocale(locale).toLocaleString({ month: "long" }));

/** The first and the last date of some photos written as one text, as fine as `g` (a range when they differ). */
export const dateRangeText = (times: DateTime[], g: Granularity, locale: string): string => {
    const ms = times.map((t) => t.toMillis());
    const first = DateTime.fromMillis(Math.min(...ms), { zone: times[0].zone });
    const last = DateTime.fromMillis(Math.max(...ms), { zone: times[0].zone });
    if (g === "year") return first.year === last.year ? `${first.year}` : `${first.year} – ${last.year}`;
    if (g === "month") {
        if (first.year === last.year && first.month === last.month) return formatDate(first, "month", locale);
        if (first.year === last.year) return `${monthName(first, locale)} – ${monthName(last, locale)} ${first.year}`;
        return `${formatDate(first, "month", locale)} – ${formatDate(last, "month", locale)}`;
    }
    return formatDate(first, "day", locale);
};

/**
 * The text of a card for some photos: the name of the album most of them are in (the date as subline), else the date alone.
 * Used for a whole chapter, and for a card the user makes at one place ("+" between tiles, "Make chapter").
 */
export const suggestCardText = (photos: ChapterPhoto[], ctx: ChapterContext): FlashbackCard => {
    const date = dateRangeText(
        photos.map((p) => p.takenAt),
        ctx.granularity,
        ctx.locale
    );
    const counts = new Map<number, number>();
    for (const p of photos) for (const id of new Set(p.albumIds)) counts.set(id, (counts.get(id) ?? 0) + 1);
    const best = [...counts.entries()]
        .filter(([id, n]) => n / photos.length >= ALBUM_SHARE && ctx.albumNames.has(id))
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    return best ? { title: ctx.albumNames.get(best[0])!, subline: date } : { title: date };
};

/** Opening card: the name of the Flashback and the years (or months) it covers. */
export const openingCard = (name: string, photos: ChapterPhoto[], locale: string): FlashbackCard => {
    const times = photos.map((p) => p.takenAt);
    const ms = times.map((t) => t.toMillis());
    const first = DateTime.fromMillis(Math.min(...ms));
    const last = DateTime.fromMillis(Math.max(...ms));
    const g: Granularity = first.year !== last.year ? "year" : "month";
    return { title: name, subline: dateRangeText(times, g, locale) };
};

export type ChapterOptions = { opening?: { name: string }; end?: FlashbackCard };

/**
 * The cards "Add chapter cards" would add. It only fills gaps: no card where the item before the chapter already is a card, so a second
 * run adds nothing. The chapters follow the order the items have. The first chapter gets no card when an opening card is asked for.
 */
export const planChapterCards = (items: ChapterItem[], ctx: Omit<ChapterContext, "granularity">, options: ChapterOptions = {}): ChapterSuggestion[] => {
    const photos = items.flatMap((i) => (i.photo ? [i.photo] : []));
    if (!photos.length) return [];
    const granularity = chooseGranularity(photos);
    const context: ChapterContext = { ...ctx, granularity };
    const hasCardBefore = (itemId: number) => {
        const index = items.findIndex((i) => i.itemId === itemId);
        return index > 0 && items[index - 1].photo === null;
    };

    const out: ChapterSuggestion[] = [];
    if (options.opening && items[0].photo !== null) {
        out.push({ beforeItemId: items[0].itemId, card: openingCard(options.opening.name, photos, ctx.locale) });
    }
    const chapters = mergeSmall(splitChapters(photos, granularity), photos.length);
    // A single chapter is the whole Flashback: the opening card (or no card at all) says it already.
    const texts = chapters.map((c) => JSON.stringify(suggestCardText(c, context)));
    // All chapters with the same text (one day): nothing to tell apart.
    if (new Set(texts).size > 1) {
        let previous = "";
        chapters.forEach((chapter, i) => {
            const card = suggestCardText(chapter, context);
            // Two chapters in a row with the same text (events on the same day) are one chapter.
            const text = JSON.stringify(card);
            const same = text === previous;
            previous = text;
            if (same || (i === 0 && options.opening) || hasCardBefore(chapter[0].itemId)) return;
            out.push({ beforeItemId: chapter[0].itemId, card });
        });
    }
    if (options.end && items[items.length - 1].photo !== null) {
        out.push({ beforeItemId: null, card: options.end });
    }
    return out;
};

/** The end card from the templates of the install: `{name}` the user's name, `{date}` month and year in the user's language. */
export const endCardFrom = (templates: { title: string; subline: string }, name: string, locale: string, now: DateTime): FlashbackCard => {
    const date = formatDate(now, "month", locale);
    const fill = (t: string) => t.split("{name}").join(name).split("{date}").join(date).trim();
    const subline = fill(templates.subline);
    return subline ? { title: fill(templates.title), subline } : { title: fill(templates.title) };
};
