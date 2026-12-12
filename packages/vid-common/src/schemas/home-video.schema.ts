import { SchemaValidate } from "@uxp/common";
import { HomeVideoBookmarkAdd, HomeVideoBookmarkParams, HomeVideoBookmarkRename, HomeVideoClipParams, HomeVideoClipUpdate, HomeVideoFrameQuery, HomeVideoPosterRequest, HomeVideoSearchQuery, HomeVideoStreamQuery } from "../types/home-video.type";

const ID_PATTERN = "^[0-9a-f]{16}$";
const LABELS_SCHEMA = { type: "array", items: { type: "string", minLength: 1, maxLength: 100 }, maxItems: 100 };

export const HomeVideoClipParamsSchema: SchemaValidate<undefined, undefined, HomeVideoClipParams> = {
    params: {
        type: "object",
        properties: { id: { type: "string", pattern: ID_PATTERN } },
        required: ["id"],
        additionalProperties: false,
    },
};

export const HomeVideoClipUpdateSchema = {
    params: HomeVideoClipParamsSchema.params,
    body: {
        type: "object",
        properties: {
            date: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$", nullable: true },
            title: { type: "string", maxLength: 200 },
            description: { type: "string", maxLength: 5000 },
            people: LABELS_SCHEMA,
            tags: LABELS_SCHEMA,
        },
        additionalProperties: false,
    },
} as unknown as SchemaValidate<HomeVideoClipUpdate, undefined, HomeVideoClipParams>;

export const HomeVideoPosterSchema = {
    params: HomeVideoClipParamsSchema.params,
    body: {
        type: "object",
        properties: { sec: { type: "number", minimum: 0 } },
        additionalProperties: false,
    },
} as unknown as SchemaValidate<HomeVideoPosterRequest, undefined, HomeVideoClipParams>;

const BOOKMARK_NAME = { type: "string", minLength: 1, maxLength: 100 };

export const HomeVideoBookmarkAddSchema = {
    params: HomeVideoClipParamsSchema.params,
    body: {
        type: "object",
        properties: { sec: { type: "number", minimum: 0 }, name: BOOKMARK_NAME },
        required: ["sec"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<HomeVideoBookmarkAdd, undefined, HomeVideoClipParams>;

const BOOKMARK_PARAMS = {
    type: "object",
    properties: { id: { type: "string", pattern: ID_PATTERN }, bookmarkId: { type: "string", pattern: "^[0-9a-f]{8}$" } },
    required: ["id", "bookmarkId"],
    additionalProperties: false,
};

export const HomeVideoBookmarkRenameSchema = {
    params: BOOKMARK_PARAMS,
    body: { type: "object", properties: { name: BOOKMARK_NAME }, required: ["name"], additionalProperties: false },
} as unknown as SchemaValidate<HomeVideoBookmarkRename, undefined, HomeVideoBookmarkParams>;

export const HomeVideoBookmarkParamsSchema = {
    params: BOOKMARK_PARAMS,
} as unknown as SchemaValidate<undefined, undefined, HomeVideoBookmarkParams>;

export const HomeVideoFrameSchema = {
    params: HomeVideoClipParamsSchema.params,
    querystring: {
        type: "object",
        properties: { sec: { type: "integer", minimum: 0 } },
        required: ["sec"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, HomeVideoFrameQuery, HomeVideoClipParams>;

export const HomeVideoStreamSchema = {
    params: HomeVideoClipParamsSchema.params,
    querystring: {
        type: "object",
        properties: { exp: { type: "integer" }, sig: { type: "string", pattern: "^[0-9a-f]{64}$" } },
        required: ["exp", "sig"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, HomeVideoStreamQuery, HomeVideoClipParams>;

export const HomeVideoSearchSchema: SchemaValidate<undefined, HomeVideoSearchQuery> = {
    querystring: {
        type: "object",
        properties: { q: { type: "string", minLength: 1, maxLength: 200 } },
        required: ["q"],
        additionalProperties: false,
    },
};
