import { SchemaValidate } from "@uxp/common";
import { PhotoIdParams, PhotoImageParams } from "./types/image.type";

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
