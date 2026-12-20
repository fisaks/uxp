import { SchemaValidate } from "@uxp/common";
import {
    UPLOAD_MAX_FILE_BYTES,
    UploadChunkQuery,
    UploadCreateRequest,
    UploadParams,
} from "../types/upload.type";

const ID_PATTERN = "^[0-9a-f]{16}$";

export const UploadParamsSchema: SchemaValidate<undefined, undefined, UploadParams> = {
    params: {
        type: "object",
        properties: { id: { type: "string", pattern: ID_PATTERN } },
        required: ["id"],
        additionalProperties: false,
    },
};

/** The size is checked against the limit by the service, so the client gets FILE_TOO_LARGE and not a validation error. */
const CREATE_PROPERTIES = {
    sizeBytes: { type: "integer", minimum: 1 },
    originalName: { type: "string", maxLength: 255 },
    date: { type: ["string", "null"], pattern: "^\\d{4}-\\d{2}-\\d{2}$", nullable: true },
    fingerprint: { type: "string", pattern: "^[0-9a-f]{40}$" },
};

export const UploadCreateSchema = {
    body: {
        type: "object",
        properties: CREATE_PROPERTIES,
        required: ["sizeBytes"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<UploadCreateRequest, undefined, undefined>;

const OFFSET = { type: "integer", minimum: 0, maximum: UPLOAD_MAX_FILE_BYTES };

export const UploadChunkSchema = {
    params: UploadParamsSchema.params,
    querystring: {
        type: "object",
        properties: { offset: OFFSET },
        required: ["offset"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, UploadChunkQuery, UploadParams>;
