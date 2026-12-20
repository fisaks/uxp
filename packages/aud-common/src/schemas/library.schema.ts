// JSON schemas that validate the payloads of the library WebSocket actions and the parameters of the cover route
import { SchemaValidate } from "@uxp/common";
import { BookParams, BookStreamQuery, CoverParams, ServiceTrackParams, ServiceTrackSearchQuery } from "../types/library.type";

const ID_PATTERN = "^[0-9a-f]{16}$";
const ID_SCHEMA = { type: "string", pattern: ID_PATTERN };

// What an artist or an album is named by: its id in the library, or its Spotify id.
const ARTIST_REF_SCHEMA = { type: "string", pattern: `${ID_PATTERN}|^spotify:artist:[A-Za-z0-9]+$` };
const ALBUM_REF_SCHEMA = { type: "string", pattern: `${ID_PATTERN}|^spotify:album:[A-Za-z0-9]+$` };

export const LibraryGetAlbumsSchema = {
    type: "object",
    properties: { artistId: ARTIST_REF_SCHEMA },
    required: ["artistId"],
    additionalProperties: false,
};

export const LibraryGetTracksSchema = {
    type: "object",
    properties: { albumId: ALBUM_REF_SCHEMA },
    required: ["albumId"],
    additionalProperties: false,
};

export const AudiobookSaveUserProgressSchema = {
    type: "object",
    properties: { albumId: ID_SCHEMA, partId: ID_SCHEMA, positionSec: { type: "number", minimum: 0 } },
    required: ["albumId", "partId", "positionSec"],
    additionalProperties: false,
};

export const AudiobookClearUserProgressSchema = {
    type: "object",
    properties: { albumId: ID_SCHEMA },
    required: ["albumId"],
    additionalProperties: false,
};

export const CoverSchema: SchemaValidate<undefined, undefined, CoverParams> = {
    params: {
        type: "object",
        properties: { collection: { type: "string", enum: ["music", "audiobooks"] }, albumId: { type: "string", pattern: ID_PATTERN } },
        required: ["collection", "albumId"],
        additionalProperties: false,
    },
};

export const BookStreamLinkSchema = {
    params: {
        type: "object",
        properties: { albumId: ID_SCHEMA },
        required: ["albumId"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, undefined, BookParams>;

export const BookStreamSchema = {
    params: BookStreamLinkSchema.params,
    querystring: {
        type: "object",
        properties: { exp: { type: "integer" }, sig: { type: "string", pattern: "^[0-9a-f]{64}$" } },
        required: ["exp", "sig"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, BookStreamQuery, BookParams>;

export const LibrarySearchSchema = {
    type: "object",
    properties: {
        query: { type: "string", maxLength: 200 },
        context: { type: "object", properties: { artistId: ID_SCHEMA, albumId: ID_SCHEMA }, additionalProperties: false },
        limit: { type: "integer", minimum: 1, maximum: 100 },
        collection: { type: "string", enum: ["music", "audiobooks"] },
        genre: { type: "string", maxLength: 100 },
        yearFrom: { type: "integer" },
        yearTo: { type: "integer" },
    },
    required: ["query"],
    additionalProperties: false,
};

export const SpotifySearchSchema = {
    type: "object",
    properties: {
        query: { type: "string", maxLength: 200 },
        offset: { type: "integer", minimum: 0, maximum: 1000 },
        /** What to look for; the tracks when left out. */
        types: { type: "array", items: { type: "string", enum: ["track", "artist", "album"] }, minItems: 1, uniqueItems: true },
    },
    required: ["query"],
    additionalProperties: false,
};

export const ServiceTrackSchema = {
    params: {
        type: "object",
        properties: { id: ID_SCHEMA },
        required: ["id"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, undefined, ServiceTrackParams>;

export const ServiceTrackSearchSchema = {
    querystring: {
        type: "object",
        properties: { q: { type: "string", minLength: 1, maxLength: 200 }, limit: { type: "integer", minimum: 1, maximum: 50 } },
        required: ["q"],
        additionalProperties: false,
    },
} as unknown as SchemaValidate<undefined, ServiceTrackSearchQuery, undefined>;
