/** Which cut of a film a subtitle is for, as far as its release text says. */
export type Cut = "theatrical" | "extended";

const THEATRICAL = /\b(theatrical|theactrical|35mm)\b/i;
const EXTENDED = /\b(extended|special|skynet|ultimate|director'?s?|dc|unrated|uncut|extreme|final)\b/i;
/** Words of an edition label that say nothing about the cut. */
const FILLER = new Set(["edition", "version", "cut", "the"]);

/** The cut the release text names; undefined when it names none, or both. */
export const cutOf = (release: string): Cut | undefined => {
    const theatrical = THEATRICAL.test(release);
    const extended = EXTENDED.test(release);
    return theatrical === extended ? undefined : theatrical ? "theatrical" : "extended";
};

/** The cut an edition label is: "Theatrical" and no label are the theatrical cut, any other label is an extended one. */
export const cutOfLabel = (label: string | null): Cut => (!label || THEATRICAL.test(label) ? "theatrical" : "extended");

/** The words of an edition label that can be looked for in a release text: "Special Edition" gives `special`. */
export const labelWords = (label: string | null): string[] =>
    (label ?? "")
        .toLowerCase()
        .split(/[^a-z0-9']+/)
        .filter((word) => word.length > 2 && !FILLER.has(word));

/** The running time a release text gives ("2hr 36min", "2:17:42"), in seconds; undefined when it gives none. */
export const runtimeOf = (release: string): number | undefined => {
    const words = /(\d{1,2})\s*(?:hr|h)\s*(\d{1,2})\s*(?:min|mn|m)(?:\s*(\d{1,2})\s*s)?/i.exec(release);
    if (words) {
        return Number(words[1]) * 3600 + Number(words[2]) * 60 + Number(words[3] ?? 0);
    }
    const clock = /\b(\d{1,2}):(\d{2}):(\d{2})\b/.exec(release);
    return clock ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) : undefined;
};
