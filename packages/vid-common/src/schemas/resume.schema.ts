import { SchemaValidate } from "@uxp/common";
import { VIDEO_ID_PATTERN } from "../types/video-id";
import { ResumeReportParams, ResumeReportRequest, SeriesAutoplayRequest, AutoplayNextRequest } from "../types/resume.type";

export const ResumeReportSchema = {
    params: {
        type: "object",
        properties: { itemId: { type: "string", pattern: VIDEO_ID_PATTERN } },
        required: ["itemId"],
        additionalProperties: false,
    },
    body: {
        type: "object",
        properties: {
            positionSec: { type: "number", minimum: 0 },
            durationSec: { type: "number", minimum: 0 },
            // A Chromecast or group id, or the id of the player tab or the inline player.
            deviceId: { type: "string", minLength: 1, maxLength: 64 },
        },
        required: ["positionSec", "durationSec", "deviceId"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<ResumeReportRequest, undefined, ResumeReportParams>;

export const ResumeRemoveSchema = {
    params: ResumeReportSchema.params,
} as unknown as SchemaValidate<undefined, undefined, ResumeReportParams>;

export const SeriesAutoplaySchema = {
    body: {
        type: "object",
        properties: {
            series: { type: "string", minLength: 1, maxLength: 256 },
            autoplay: { type: ["boolean", "null"] },
        },
        required: ["series", "autoplay"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<SeriesAutoplayRequest>;

export const AutoplayNextSchema = {
    body: {
        type: "object",
        properties: { autoplay: { type: "boolean" } },
        required: ["autoplay"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<AutoplayNextRequest>;
