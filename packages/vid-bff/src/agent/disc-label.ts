export type ParsedLabel = {
    title: string;
    season?: number;
    disc?: number;
};

const SEASON_PATTERN = /(?:^|[\s._-])(?:s|season|series)[\s._-]?(\d{1,2})(?![a-z0-9])/i;
const DISC_PATTERN = /(?:^|[\s._-])(?:d|disc|disk|cd)[\s._-]?(\d{1,2})(?![a-z0-9])/i;
/** Words a disc label adds to the title. */
const NOISE_PATTERN = /(?:^|[\s._-])(?:dvd|bluray|blu-ray|bd|uhd|pal|ntsc|video|movie)(?![a-z0-9])/gi;

/** The title, season and disc number in a disc label such as `SHOW_S3_D2` or `THE_MATRIX_DVD`. */
export const parseDiscLabel = (label: string): ParsedLabel => {
    let text = label.trim();
    const season = SEASON_PATTERN.exec(text);
    if (season) {
        text = text.replace(season[0], " ");
    }
    const disc = DISC_PATTERN.exec(text);
    if (disc) {
        text = text.replace(disc[0], " ");
    }
    const title = text.replace(NOISE_PATTERN, " ").replace(/[._]+/g, " ").replace(/\s{2,}/g, " ").trim();
    return { title, season: season ? Number(season[1]) : undefined, disc: disc ? Number(disc[1]) : undefined };
};
