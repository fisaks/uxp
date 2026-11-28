import { SchemaValidate } from "@uxp/common";
import { AgentRegisterRequest } from "../types/agent.type";

const ID_PATTERN = "^[0-9a-f]{16}$";

/** The payload of the accept and revoke actions. */
export const AgentParamsSchema = {
    type: "object",
    properties: { id: { type: "string", pattern: ID_PATTERN } },
    required: ["id"],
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
