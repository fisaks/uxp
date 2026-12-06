/** Languages that have two three-letter codes (the bibliographic one is common in files), so `fre` and `fra` are the same language. */
const LANGUAGE_ALIASES: Record<string, string> = {
    fre: "fra", ger: "deu", chi: "zho", dut: "nld", cze: "ces", gre: "ell", per: "fas", rum: "ron", slo: "slk", ice: "isl",
    wel: "cym", baq: "eus", arm: "hye", geo: "kat", mac: "mkd", may: "msa", mao: "mri", bur: "mya", tib: "bod", alb: "sqi",
};

/** The one three-letter code a language is compared by. */
export const canonicalLanguage = (code: string): string => LANGUAGE_ALIASES[code] ?? code;

/** TMDB gives the original language of a film as ISO 639-1 (`ko`); discs and files use ISO 639-2 (`kor`). */
const ISO_639_2_OF_639_1: Record<string, string> = {
    en: "eng", sv: "swe", fi: "fin", no: "nor", nb: "nor", nn: "nor", da: "dan", is: "isl", de: "deu", nl: "nld", fr: "fra", es: "spa",
    pt: "por", it: "ita", ru: "rus", uk: "ukr", pl: "pol", cs: "ces", sk: "slk", hu: "hun", ro: "ron", bg: "bul", el: "ell", tr: "tur",
    he: "heb", ar: "ara", fa: "fas", hi: "hin", ta: "tam", te: "tel", th: "tha", vi: "vie", id: "ind", ms: "msa", zh: "zho", cn: "zho",
    ja: "jpn", ko: "kor", et: "est", lv: "lav", lt: "lit", hr: "hrv", sr: "srp", sl: "slv", ca: "cat",
};

/** The three-letter code of a TMDB language, or null when it is not known (TMDB also has `xx` for a film with no spoken language). */
export const toIso639_2 = (code: string | null | undefined): string | null => (code ? (ISO_639_2_OF_639_1[code] ?? null) : null);

/** MakeMKV names what it cannot read out as text by the picture format (PGS, VobSub); a disc rarely has text subtitles. */
export const isTextSubtitleCodec = (codec: string | undefined): boolean => /srt|text|utf|ass|ssa|vtt/i.test(codec ?? "");

/** The two-letter code of a three-letter language (`swe` is `sv`), which is what OpenSubtitles takes. Null when it is not known. */
export const toIso639_1 = (code: string): string | null => {
    const canonical = canonicalLanguage(code);
    return Object.entries(ISO_639_2_OF_639_1).find(([, three]) => three === canonical)?.[0] ?? null;
};
