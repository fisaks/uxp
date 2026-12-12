import { SchemaValidate } from "@uxp/common";
import { HomeVideoStreamQuery } from "../types/home-video.type";
import { MovieAudioUpdate, MovieCopyRequest, MovieItemParams, MovieItemsQuery, MovieItemUpdate, MovieMatchQuery, MovieMatchUpdate, MovieSearchQuery, PlaybackChoiceParams, PlaybackDefaults, MovieStreamQuery, MovieSubtitleParams, MovieSubtitleUpdate } from "../types/movie.type";
import { MOVIE_ID_PATTERN } from "../types/video-id";

export const MovieItemParamsSchema: SchemaValidate<undefined, undefined, MovieItemParams> = {
    params: {
        type: "object",
        properties: { id: { type: "string", pattern: MOVIE_ID_PATTERN } },
        required: ["id"],
        additionalProperties: false,
    },
};

/** The id of the film, as a message payload. */
export const MovieCopiesSchema = {
    type: "object",
    properties: { id: { type: "string", pattern: MOVIE_ID_PATTERN } },
    required: ["id"],
    additionalProperties: false,
};

export const MovieItemsSchema = {
    querystring: {
        type: "object",
        properties: { category: { type: "string", enum: ["movies", "kids", "tv"] } },
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, MovieItemsQuery>;

export const MovieItemUpdateSchema = {
    params: MovieItemParamsSchema.params,
    body: {
        type: "object",
        properties: {
            title: { type: "string", minLength: 1, maxLength: 200 },
            year: { type: ["integer", "null"], minimum: 1888, maximum: 2100, nullable: true },
        },
        additionalProperties: false,
    },
} as unknown as SchemaValidate<MovieItemUpdate, undefined, MovieItemParams>;

export const MovieAudioUpdateSchema = {
    params: MovieItemParamsSchema.params,
    body: {
        type: "object",
        properties: { audio: { type: "integer", minimum: 0, maximum: 31 }, fromStart: { type: "boolean" } },
        required: ["audio"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<MovieAudioUpdate, undefined, MovieItemParams>;

export const MovieCopyRequestSchema = {
    params: MovieItemParamsSchema.params,
    body: {
        type: "object",
        properties: { audio: { type: "integer", minimum: 0, maximum: 31 }, stereo: { type: "boolean" } },
        required: ["audio", "stereo"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<MovieCopyRequest, undefined, MovieItemParams>;

export const MovieSubtitleSchema = {
    params: {
        type: "object",
        properties: { id: { type: "string", pattern: MOVIE_ID_PATTERN }, index: { type: "integer", minimum: 0, maximum: 99 } },
        required: ["id", "index"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, undefined, MovieSubtitleParams>;

export const MovieSubtitleUpdateSchema = {
    params: MovieItemParamsSchema.params,
    body: {
        type: "object",
        properties: { subtitle: { type: ["integer", "null"], minimum: 0, maximum: 99 } },
        required: ["subtitle"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<MovieSubtitleUpdate, undefined, MovieItemParams>;

export const MovieSignedSubtitleSchema = {
    params: MovieSubtitleSchema.params,
    querystring: {
        type: "object",
        properties: { exp: { type: "integer" }, sig: { type: "string", pattern: "^[0-9a-f]{64}$" } },
        required: ["exp", "sig"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, HomeVideoStreamQuery, MovieSubtitleParams>;

export const MovieStreamSchema = {
    params: MovieItemParamsSchema.params,
    querystring: {
        type: "object",
        properties: { exp: { type: "integer" }, sig: { type: "string", pattern: "^[0-9a-f]{64}$" } },
        required: ["exp", "sig"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, HomeVideoStreamQuery, MovieItemParams>;

export const MovieVideoStreamSchema = {
    params: MovieItemParamsSchema.params,
    querystring: {
        type: "object",
        properties: { exp: { type: "integer" }, sig: { type: "string", pattern: "^[0-9a-f]{64}$" }, audio: { type: "integer", minimum: 0, maximum: 31 }, stereo: { type: "boolean" } },
        required: ["exp", "sig"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, MovieStreamQuery, MovieItemParams>;

export const MovieMatchSearchSchema = {
    params: MovieItemParamsSchema.params,
    querystring: {
        type: "object",
        properties: {
            q: { type: "string", minLength: 1, maxLength: 200 },
            person: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 10 },
            genre: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 10 },
        },
        anyOf: [{ required: ["q"] }, { required: ["person"] }, { required: ["genre"] }],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, MovieMatchQuery, MovieItemParams>;

export const MovieMatchUpdateSchema = {
    params: MovieItemParamsSchema.params,
    body: {
        type: "object",
        properties: {
            tmdbId: { type: ["integer", "null"], minimum: 1, nullable: true },
            kind: { type: "string", enum: ["movie", "tv"] },
        },
        required: ["tmdbId"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<MovieMatchUpdate, undefined, MovieItemParams>;

export const MovieSearchSchema = {
    querystring: {
        type: "object",
        properties: {
            q: { type: "string", minLength: 1, maxLength: 200 },
            person: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 10 },
            genre: { type: "array", items: { type: "string", minLength: 1, maxLength: 200 }, maxItems: 10 },
        },
        anyOf: [{ required: ["q"] }, { required: ["person"] }, { required: ["genre"] }],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, MovieSearchQuery>;

const nullableLanguage = { type: ["string", "null"], pattern: "^[a-z]{3}$", nullable: true };

export const PlaybackDefaultsSchema = {
    body: {
        type: "object",
        properties: { audioLanguage: nullableLanguage, subtitleLanguage: nullableLanguage },
        required: ["audioLanguage", "subtitleLanguage"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<PlaybackDefaults>;

export const PlaybackChoiceClearSchema = {
    params: {
        type: "object",
        properties: { kind: { type: "string", enum: ["audio", "subtitle"] } },
        required: ["kind"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, undefined, PlaybackChoiceParams>;
