import { SchemaValidate } from "@uxp/common";
import { AddAlbumPhotosRequest, AlbumIdParams, AlbumNameRequest, AlbumPhotoParams, SetAlbumCoverRequest } from "./types/album.type";
import { CastDeviceParams, CastImageParams, CastImageQuery, CastSettingsRequest, CastStartRequest } from "./types/cast.type";
import { PhotoIdParams, PhotoImageParams } from "./types/image.type";
import { AdjustSettings, AddTagRequest, AddTagToPhotosRequest, PhotoTagParams, RedEyeRequest, SetCaptionRequest, SetFavoriteRequest, SetFavoritesRequest, TagIdParams, RenameTagRequest, MergeTagRequest, UntagPhotosRequest } from "./types/photo.type";
import { PhotoIdsRequest, RotatePhotosRequest } from "./types/trash.type";
import { PhotoSearchQuery } from "./types/search.type";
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
        properties: { id: { type: "integer", minimum: 1 }, size: { type: "string", enum: ["thumb", "preview", "full"] } },
        required: ["id", "size"],
        additionalProperties: false,
    },
    // The file hash (64) with the turn, the red-eye fixes and the adjustment after it, "_r270_e1a2b3c4d_a1a2b3c4d".
    querystring: {
        type: "object",
        properties: { v: { type: "string", maxLength: 100, nullable: true } },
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

export const SetFavoritesSchema = {
    body: {
        type: "object",
        properties: {
            photoIds: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 1000, uniqueItems: true },
            favorite: { type: "boolean" },
        },
        required: ["photoIds", "favorite"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<SetFavoritesRequest, undefined, undefined>;

export const SetCaptionSchema = {
    params: PhotoIdParamsSchema.params,
    body: {
        type: "object",
        properties: { caption: { type: "string", maxLength: 2000 } },
        required: ["caption"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<SetCaptionRequest, undefined, PhotoIdParams>;

export const TagIdParamsSchema: SchemaValidate<undefined, undefined, TagIdParams> = {
    params: {
        type: "object",
        properties: { id: { type: "integer", minimum: 1 } },
        required: ["id"],
        additionalProperties: false,
    },
};

export const UntagPhotosSchema = {
    params: TagIdParamsSchema.params,
    body: {
        type: "object",
        properties: {
            photoIds: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 1000, uniqueItems: true },
        },
        required: ["photoIds"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<UntagPhotosRequest, undefined, TagIdParams>;

export const RenameTagSchema = {
    params: TagIdParamsSchema.params,
    body: {
        type: "object",
        properties: { name: { type: "string", minLength: 1, maxLength: 100 } },
        required: ["name"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<RenameTagRequest, undefined, TagIdParams>;

export const MergeTagSchema = {
    params: TagIdParamsSchema.params,
    body: {
        type: "object",
        properties: { targetId: { type: "integer", minimum: 1 } },
        required: ["targetId"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<MergeTagRequest, undefined, TagIdParams>;

export const AddTagSchema = {
    params: PhotoIdParamsSchema.params,
    body: {
        type: "object",
        properties: { name: { type: "string", minLength: 1, maxLength: 100 } },
        required: ["name"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<AddTagRequest, undefined, PhotoIdParams>;

export const AddTagToPhotosSchema = {
    body: {
        type: "object",
        properties: {
            photoIds: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 1000, uniqueItems: true },
            names: { type: "array", items: { type: "string", minLength: 1, maxLength: 100 }, minItems: 1, maxItems: 50 },
        },
        required: ["photoIds", "names"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<AddTagToPhotosRequest, undefined, undefined>;

export const PhotoTagParamsSchema: SchemaValidate<undefined, undefined, PhotoTagParams> = {
    params: {
        type: "object",
        properties: { id: { type: "integer", minimum: 1 }, tagId: { type: "integer", minimum: 1 } },
        required: ["id", "tagId"],
        additionalProperties: false,
    },
};

const idProp = { type: "integer", minimum: 1 };

export const AlbumIdParamsSchema: SchemaValidate<undefined, undefined, AlbumIdParams> = {
    params: { type: "object", properties: { id: idProp }, required: ["id"], additionalProperties: false },
} as unknown as SchemaValidate<undefined, undefined, AlbumIdParams>;

export const AlbumPhotoParamsSchema: SchemaValidate<undefined, undefined, AlbumPhotoParams> = {
    params: { type: "object", properties: { id: idProp, photoId: idProp }, required: ["id", "photoId"], additionalProperties: false },
} as unknown as SchemaValidate<undefined, undefined, AlbumPhotoParams>;

const nameBody = {
    type: "object",
    properties: { name: { type: "string", minLength: 1, maxLength: 200 } },
    required: ["name"],
    additionalProperties: false,
};

export const CreateAlbumSchema = { body: nameBody } as unknown as SchemaValidate<AlbumNameRequest, undefined, undefined>;

export const RenameAlbumSchema = { params: AlbumIdParamsSchema.params, body: nameBody } as unknown as SchemaValidate<AlbumNameRequest, undefined, AlbumIdParams>;

export const AddAlbumPhotosSchema = {
    params: AlbumIdParamsSchema.params,
    body: {
        type: "object",
        properties: { photoIds: { type: "array", items: idProp, minItems: 1, maxItems: 1000, uniqueItems: true } },
        required: ["photoIds"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<AddAlbumPhotosRequest, undefined, AlbumIdParams>;

export const SetAlbumCoverSchema = {
    params: AlbumIdParamsSchema.params,
    body: { type: "object", properties: { photoId: idProp }, required: ["photoId"], additionalProperties: false },
} as unknown as SchemaValidate<SetAlbumCoverRequest, undefined, AlbumIdParams>;

export const PhotoSearchSchema: SchemaValidate<undefined, PhotoSearchQuery> = {
    querystring: {
        type: "object",
        properties: { q: { type: "string", minLength: 1, maxLength: 200 } },
        required: ["q"],
        additionalProperties: false,
    },
};

/** Body of red-eye: a tap on the shown photo. */
export const RedEyeSchema = {
    params: PhotoIdParamsSchema.params,
    body: {
        type: "object",
        properties: {
            x: { type: "number", minimum: 0, maximum: 1 },
            y: { type: "number", minimum: 0, maximum: 1 },
            r: { type: "number", minimum: 0.002, maximum: 0.05 },
            strength: { type: "integer", minimum: -2, maximum: 2 },
        },
        required: ["x", "y"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<RedEyeRequest, undefined, PhotoIdParams>;

const adjustProperties = {
    brightness: { type: "integer", minimum: -100, maximum: 100 },
    contrast: { type: "integer", minimum: -100, maximum: 100 },
    warmth: { type: "integer", minimum: -100, maximum: 100 },
    sharpness: { type: "integer", minimum: 0, maximum: 100 },
};

/** Body of adjust: the settings the photo gets; an empty object takes the adjustment away. */
export const AdjustSchema = {
    params: PhotoIdParamsSchema.params,
    body: { type: "object", properties: adjustProperties, additionalProperties: false },
} as unknown as SchemaValidate<AdjustSettings, undefined, PhotoIdParams>;

/** The settings as a query, for a throwaway preview while a slider is dragged. */
export const AdjustPreviewSchema = {
    params: PhotoIdParamsSchema.params,
    // `big`: at the size of the real preview instead of the small one (for the before image, to compare with the real preview).
    querystring: { type: "object", properties: { ...adjustProperties, big: { type: "boolean" } }, additionalProperties: false },
} as unknown as SchemaValidate<undefined, AdjustSettings & { big?: boolean }, PhotoIdParams>;

/** Body of rotate: the photos and the turn. */
export const RotatePhotosSchema = {
    body: {
        type: "object",
        properties: {
            photoIds: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 1000, uniqueItems: true },
            angle: { type: "integer", enum: [90, -90, 180] },
        },
        required: ["photoIds", "angle"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<RotatePhotosRequest, undefined, undefined>;

/** Body of trash, restore and purge: the photos to act on. */
export const PhotoIdsSchema = {
    body: {
        type: "object",
        properties: {
            photoIds: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 1000, uniqueItems: true },
        },
        required: ["photoIds"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<PhotoIdsRequest, undefined, undefined>;

export const CastStartSchema = {
    body: {
        type: "object",
        properties: {
            deviceIds: { type: "array", items: { type: "string", minLength: 1, maxLength: 64 }, minItems: 1, maxItems: 10, uniqueItems: true },
            photoIds: { type: "array", items: { type: "integer", minimum: 1 }, minItems: 1, maxItems: 5000 },
            start: { type: "integer", minimum: 0 },
            intervalSec: { type: "integer", minimum: 2, maximum: 120 },
            loop: { type: "boolean" },
        },
        required: ["deviceIds", "photoIds", "start", "intervalSec", "loop"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<CastStartRequest, undefined, undefined>;

export const CastDeviceParamsSchema: SchemaValidate<undefined, undefined, CastDeviceParams> = {
    params: {
        type: "object",
        properties: { deviceId: { type: "string", minLength: 1, maxLength: 64 } },
        required: ["deviceId"],
        additionalProperties: false,
    },
};

/** The signed link a Chromecast fetches a photo with: it has no cookie. */
export const CastImageSchema: SchemaValidate<undefined, CastImageQuery, CastImageParams> = {
    params: {
        type: "object",
        properties: { id: { type: "integer", minimum: 1 } },
        required: ["id"],
        additionalProperties: false,
    },
    querystring: {
        type: "object",
        properties: { exp: { type: "integer" }, sig: { type: "string", maxLength: 128 } },
        required: ["exp", "sig"],
        additionalProperties: false,
    },
};

export const CastSettingsSchema = {
    params: CastDeviceParamsSchema.params,
    body: {
        type: "object",
        properties: { intervalSec: { type: "integer", minimum: 2, maximum: 120 }, loop: { type: "boolean" } },
        required: ["intervalSec", "loop"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<CastSettingsRequest, undefined, CastDeviceParams>;
