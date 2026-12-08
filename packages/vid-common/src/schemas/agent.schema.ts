import { SchemaValidate } from "@uxp/common";
import { AgentRegisterRequest, RIP_UPLOAD_MAX_BYTES, RipUploadParams, RipUploadRequest } from "../types/agent.type";
import { UploadChunkQuery } from "../types/upload.type";

const ID_PATTERN = "^[0-9a-f]{16}$";

/** The payload of the accept and revoke actions. */
export const AgentParamsSchema = {
    type: "object",
    properties: { id: { type: "string", pattern: ID_PATTERN } },
    required: ["id"],
    additionalProperties: false,
};

/** The payload of the eject and scan actions. A drive id is a Windows drive letter and a colon. */
export const AgentDriveSchema = {
    type: "object",
    properties: { id: { type: "string", pattern: ID_PATTERN }, drive: { type: "string", pattern: "^[A-Z]:$" } },
    required: ["id", "drive"],
    additionalProperties: false,
};

/** An Ed25519 public key in SPKI DER is 44 bytes: 60 characters of base64. */
export const AgentRegisterSchema = {
    body: {
        type: "object",
        properties: {
            publicKey: { type: "string", pattern: "^[A-Za-z0-9+/]{59}=$" },
            name: { type: "string", minLength: 1, maxLength: 64 },
            version: { type: "string", minLength: 1, maxLength: 32 },
        },
        required: ["publicKey", "name", "version"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<AgentRegisterRequest, undefined, undefined>;

/** The payload of the identify action. */
export const DiscIdentifySchema = {
    type: "object",
    properties: {
        id: { type: "string", pattern: ID_PATTERN },
        drive: { type: "string", pattern: "^[A-Z]:$" },
        query: { type: "string", minLength: 1, maxLength: 200 },
    },
    required: ["id", "drive"],
    additionalProperties: false,
};

/** The payload of the choose action. */
export const DiscChooseSchema = {
    type: "object",
    properties: {
        id: { type: "string", pattern: ID_PATTERN },
        drive: { type: "string", pattern: "^[A-Z]:$" },
        tmdbId: { type: "integer", minimum: 1 },
        kind: { type: "string", enum: ["movie", "tv"] },
        season: { type: "integer", minimum: 0, maximum: 99 },
    },
    required: ["id", "drive", "tmdbId", "kind"],
    additionalProperties: false,
};

/** The payload of the plan action: which titles to rip, and which episode each is. */
export const DiscPlanSchema = {
    type: "object",
    properties: {
        id: { type: "string", pattern: ID_PATTERN },
        drive: { type: "string", pattern: "^[A-Z]:$" },
        audioLanguages: { type: "array", maxItems: 20, items: { type: "string", pattern: "^[a-z]{3}$" } },
        defaultAudioLanguage: { type: "string", pattern: "^[a-z]{3}$" },
        subtitleLanguages: { type: "array", maxItems: 20, items: { type: "string", pattern: "^[a-z]{3}$" } },
        kids: { type: "boolean" },
        titles: {
            type: "array",
            maxItems: 200,
            items: {
                type: "object",
                properties: {
                    index: { type: "integer", minimum: 0 },
                    selected: { type: "boolean" },
                    episode: { type: "integer", minimum: 1, maximum: 999 },
                    edition: { type: "string", maxLength: 100 },
                },
                required: ["index", "selected"],
                additionalProperties: false,
            },
        },
    },
    required: ["id", "drive"],
    additionalProperties: false,
};

/** The payload of the retry action of a job. */
export const RipJobSchema = {
    type: "object",
    properties: { job: { type: "string", pattern: "^[0-9a-f]{32}$" } },
    required: ["job"],
    additionalProperties: false,
};

/** The payload of the discard action of an item. A job id is made by VID: 32 hex characters. */
export const RipItemSchema = {
    type: "object",
    properties: { job: { type: "string", pattern: "^[0-9a-f]{32}$" }, title: { type: "integer", minimum: 0, maximum: 999 } },
    required: ["job", "title"],
    additionalProperties: false,
};

/** The payload of the add-edition action of an item: the label the new file gets, e.g. `Director's Cut`. */
export const RipItemEditionSchema = {
    type: "object",
    properties: {
        job: { type: "string", pattern: "^[0-9a-f]{32}$" },
        title: { type: "integer", minimum: 0, maximum: 999 },
        edition: { type: "string", minLength: 1, maxLength: 100 },
    },
    required: ["job", "title", "edition"],
    additionalProperties: false,
};

/** The body of a rip upload. The size is checked against the limit by the service, so the agent gets FILE_TOO_LARGE and not a validation error. */
export const RipUploadSchema = {
    body: {
        type: "object",
        properties: {
            job: { type: "string", pattern: "^[0-9a-f]{32}$" },
            title: { type: "integer", minimum: 0 },
            kind: { type: "string", enum: ["mp4", "subtitle"] },
            suffix: { type: "string", pattern: "^\\.[A-Za-z0-9_-]{1,20}\\.vtt$" },
            sizeBytes: { type: "integer", minimum: 1 },
            sha256: { type: "string", pattern: "^[0-9a-f]{64}$" },
        },
        required: ["job", "title", "kind", "sizeBytes", "sha256"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<RipUploadRequest, undefined, undefined>;

export const RipUploadChunkSchema = {
    params: {
        type: "object",
        properties: { id: { type: "string", pattern: "^[0-9a-f]{16}$" } },
        required: ["id"],
        additionalProperties: false,
    },
    querystring: {
        type: "object",
        properties: { offset: { type: "integer", minimum: 0, maximum: RIP_UPLOAD_MAX_BYTES } },
        required: ["offset"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, UploadChunkQuery, RipUploadParams>;
