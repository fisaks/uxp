import { isMovieId, MovieItem, MovieSubtitle } from "@vid/common";
import { homeVideoService } from "../home-video/home-video.service";
import { movieService } from "../movie/movie.service";

/** What the cast needs to know of a video to play it, whichever kind it is. */
export type Playable = {
    id: string;
    /** What the TV shows. */
    title: string;
    /** The file, for the log. */
    file: string;
    /** The path of the signed stream route, without the id and the query. */
    streamRoute: string;
    /** The path of the signed poster route, without the id and the query. Undefined when the video has no poster. */
    posterRoute?: string;
    /** The audio track to stream, 0 for the first. Only films have more than one. */
    audio: number;
    /** The path of the signed subtitle route, without the id, the number and the query. Only films have subtitles. */
    subtitleRoute: string;
    subtitles: MovieSubtitle[];
    /** The index of the subtitle that shows when the film starts, null for none. */
    subtitle: number | null;
};

const HOME_VIDEO_STREAM = "/api/home-videos/stream/";
const MOVIE_STREAM = "/api/movies/stream/";
const MOVIE_SUBTITLE = "/api/movies/subtitle/";

/** The title as the app names a clip: the title, else the date as d.M.yyyy, else the file name. */
const clipTitle = (title: string, date: string | null, file: string): string => {
    if (title) {
        return title;
    }
    if (date) {
        const [year, month, day] = date.split("-").map(Number);
        return `${day}.${month}.${year}`;
    }
    return file;
};

const episodeTitle = (item: MovieItem): string =>
    `${item.series} S${String(item.season).padStart(2, "0")}E${String(item.episode).padStart(2, "0")} ${item.title}`;

/**
 * The video with the id, undefined when there is none. The id tells whether it is a home video or a movie. A film plays with the
 * audio track and subtitle of `username`, the user who started it; without one, with the first track and no subtitle.
 */
export const findPlayable = (id: string, username?: string): Playable | undefined => {
    if (isMovieId(id)) {
        const item = movieService.get(id, username);
        return (
            item && {
                id,
                title: item.kind === "episode" ? episodeTitle(item) : item.title,
                file: item.file,
                streamRoute: MOVIE_STREAM,
                posterRoute: item.hasPoster ? "/api/movies/poster/" : undefined,
                audio: item.audio,
                subtitleRoute: MOVIE_SUBTITLE,
                subtitles: item.subtitles,
                subtitle: item.subtitle,
            }
        );
    }
    const clip = homeVideoService.get(id);
    return (
        clip && {
            id,
            title: clipTitle(clip.title, clip.date, clip.file),
            file: clip.file,
            streamRoute: HOME_VIDEO_STREAM,
            posterRoute: "/api/home-videos/poster/",
            audio: 0,
            subtitleRoute: MOVIE_SUBTITLE,
            subtitles: [],
            subtitle: null,
        }
    );
};

/** The video when the address is a stream link of ours. */
export const playableOfStream = (baseUrl: string, contentId: string, username?: string): Playable | undefined => {
    for (const route of [HOME_VIDEO_STREAM, MOVIE_STREAM]) {
        if (contentId.startsWith(`${baseUrl}${route}`)) {
            return findPlayable(contentId.slice(baseUrl.length + route.length).split("?")[0], username);
        }
    }
    return undefined;
};
