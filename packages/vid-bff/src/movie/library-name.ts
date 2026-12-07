import { safeName } from "./safe-name";

/** The two digits of a season or an episode number. */
const two = (n: number) => String(n).padStart(2, "0");

/** Where a film goes inside its category folder: `Title (Year)/Title (Year).mp4`, or `Title (Year)/Title (Year) - Edition.mp4` for an edition with a label. */
export const filmFile = (title: string, year: number | null, edition?: string): string => {
    const name = safeName(year ? `${title} (${year})` : title);
    return `${name}/${edition ? safeName(`${name} - ${edition}`) : name}.mp4`;
};

/** Where an episode goes inside the series folder: `Series/Season 01/Series - S01E02 - Title.mp4`. */
export const episodeFile = (series: string, season: number, episode: number, title: string): string =>
    `${safeName(series)}/Season ${two(season)}/${safeName(`${series} - S${two(season)}E${two(episode)} - ${title}`)}.mp4`;
