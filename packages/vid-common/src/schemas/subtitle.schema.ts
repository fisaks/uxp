import { MOVIE_ID_PATTERN } from "../types/video-id";

const LANGUAGE_PATTERN = "^[a-z]{3}$";

export const SubtitleSearchSchema = {
    type: "object",
    properties: { item: { type: "string", pattern: MOVIE_ID_PATTERN }, language: { type: "string", pattern: LANGUAGE_PATTERN } },
    required: ["item", "language"],
    additionalProperties: false,
};

/** At most 500 entries: a whole series in one language. */
export const SubtitleQueueSchema = {
    type: "object",
    properties: {
        entries: {
            type: "array",
            minItems: 1,
            maxItems: 500,
            items: {
                type: "object",
                properties: {
                    item: { type: "string", pattern: MOVIE_ID_PATTERN },
                    language: { type: "string", pattern: LANGUAGE_PATTERN },
                    fileId: { type: "integer", minimum: 1 },
                },
                required: ["item", "language"],
                additionalProperties: false,
            },
        },
    },
    required: ["entries"],
    additionalProperties: false,
};

export const SubtitleDownloadSchema = {
    type: "object",
    properties: { id: { type: "string", pattern: "^[0-9a-f]{16}$" } },
    required: ["id"],
    additionalProperties: false,
};

export const SubtitleLinesSchema = SubtitleSearchSchema;

export const SubtitleCuesSchema = SubtitleSearchSchema;

export const SubtitleEditSchema = {
    type: "object",
    properties: {
        item: { type: "string", pattern: MOVIE_ID_PATTERN },
        language: { type: "string", pattern: LANGUAGE_PATTERN },
        edits: {
            type: "array",
            minItems: 1,
            maxItems: 5000,
            items: {
                type: "object",
                properties: { index: { type: "integer", minimum: 0 }, text: { type: "string", minLength: 1, maxLength: 1000 } },
                required: ["index", "text"],
                additionalProperties: false,
            },
        },
    },
    required: ["item", "language", "edits"],
    additionalProperties: false,
};

export const SubtitleRemoveSchema = SubtitleSearchSchema;

const SECONDS = { type: "number", minimum: 0, maximum: 100000 };

export const SubtitleRetimeSchema = {
    type: "object",
    properties: {
        item: { type: "string", pattern: MOVIE_ID_PATTERN },
        language: { type: "string", pattern: LANGUAGE_PATTERN },
        firstFrom: SECONDS,
        firstTo: SECONDS,
        lastFrom: SECONDS,
        lastTo: SECONDS,
    },
    required: ["item", "language", "firstFrom", "firstTo"],
    dependencies: { lastFrom: ["lastTo"], lastTo: ["lastFrom"] },
    additionalProperties: false,
};
