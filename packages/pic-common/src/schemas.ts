import { SchemaValidate } from "@uxp/common";
import { PhotoIdParams, PhotoImageParams } from "./types/image.type";
import { SetCaptionRequest, SetFavoriteRequest } from "./types/photo.type";
import { SetPhotoDateRequest, TimelineDayParams } from "./types/timeline.type";

export const PhotoIdParamsSchema: SchemaValidate<undefined, undefined, PhotoIdParams> = {
    params: {
        type: "object",
        properties: { id: { type: "integer", minimum: 1 } },
        required: ["id"],
        additionalProperties: false,
    },
};

/** The `v` query is the file hash. The server ignores it, it only makes the URL change when the file does, so the browser can cache for good. */
export const PhotoImageParamsSchema: SchemaValidate<undefined, { v?: string }, PhotoImageParams> = {
    params: {
        type: "object",
        properties: { id: { type: "integer", minimum: 1 }, size: { type: "string", enum: ["thumb", "preview"] } },
        required: ["id", "size"],
        additionalProperties: false,
    },
    querystring: {
        type: "object",
        properties: { v: { type: "string", maxLength: 64, nullable: true } },
        additionalProperties: false,
    },
};

export const TimelineDayParamsSchema: SchemaValidate<undefined, undefined, TimelineDayParams> = {
    params: {
        type: "object",
        properties: { date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" } },
        required: ["date"],
        additionalProperties: false,
    },
};

export const SetPhotoDateSchema = {
    body: {
        type: "object",
        properties: {
            ids: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 1000, uniqueItems: true },
            date: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
        },
        required: ["ids", "date"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<SetPhotoDateRequest, undefined, undefined>;

export const SetFavoriteSchema = {
    params: PhotoIdParamsSchema.params,
    body: {
        type: "object",
        properties: { favorite: { type: "boolean" } },
        required: ["favorite"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<SetFavoriteRequest, undefined, PhotoIdParams>;

export const SetCaptionSchema = {
    params: PhotoIdParamsSchema.params,
    body: {
        type: "object",
        properties: { caption: { type: "string", maxLength: 2000 } },
        required: ["caption"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<SetCaptionRequest, undefined, PhotoIdParams>;
