import { HomeVideoStreamLink, isMovieId, MovieStreamLink, MovieStreamReady } from "@vid/common";
import axiosInstance from "./axiosInstance";
import { getBaseUrl } from "@uxp/ui-lib";

/** An address on the API of the BFF. */
export const apiUrl = (path: string) => `${getBaseUrl().replace(/\/$/, "")}/api/${path}`;

const homeVideosUrl = (path: string) => apiUrl(`home-videos/${path}`);

/** A stream link is made for one playback and runs out, so it is not cached like the data of the pages. The id tells a clip from a film. */
export const createStreamLink = (id: string) =>
    axiosInstance
        .post<
            HomeVideoStreamLink | MovieStreamLink
        >(apiUrl(isMovieId(id) ? `movies/items/${id}/stream-link` : `home-videos/clips/${id}/stream-link`))
        .then(({ data }) => data);

export const thumbnailUrl = (id: string) => homeVideosUrl(`clips/${id}/thumbnail`);

/** The stream link is a path on the API; the browser plays it from the same address as the rest of the API. */
export const streamUrl = (link: HomeVideoStreamLink | MovieStreamLink) => `${getBaseUrl().replace(/\/$/, "")}${link.path}`;

/** Asks whether the file behind the address of a film stream is made, so it can be seeked. The address is the one of the stream. */
export const isStreamReady = (filmStreamUrl: string) =>
    axiosInstance.get<MovieStreamReady>(filmStreamUrl.replace("/movies/stream/", "/movies/stream-ready/")).then(({ data }) => data.ready);
