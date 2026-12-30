import {
    FlashbackCardImageParams,
    FlashbackCardImageSchema,
    FlashbackCardDraftSchema,
    FlashbackCardDraftQuery,
    FlashbackCardSuggestionSchema,
    FlashbackCardSuggestionRequest,
    FlashbackStylePreviewParams,
    FlashbackBorderPreviewParams,
    FlashbackBackdropPreviewParams,
    FlashbackBackdropPreviewSchema,
    flashbackBorderBox,
    FlashbackBorderPreviewSchema,
    FlashbackStylePreviewSchema,
    AddFlashbackCardsRequest,
    AddFlashbackCardsResult,
    AddFlashbackCardsSchema,
    AddFlashbackChapterCardsRequest,
    AddFlashbackChapterCardsSchema,
    PicEndCardSettings,
    PicEndCardSettingsResponse,
    PicEndCardSettingsSchema,
    FlashbackCard,
    FlashbackItemOrderRequest,
    FlashbackItemOrderSchema,
    FlashbackItemParams,
    FlashbackItemParamsSchema,
    RemoveFlashbackCardsRequest,
    RemoveFlashbackCardsSchema,
    AddFlashbackPhotosRequest,
    AddFlashbackPhotosResult,
    AddFlashbackPhotosSchema,
    AddFlashbackSongSchema,
    FlashbackCreateRequest,
    FlashbackCreateSchema,
    FlashbackDetail,
    FlashbackIdParams,
    FlashbackIdParamsSchema,
    FlashbackMusicSearchQuery,
    FlashbackMusicSearchSchema,
    FlashbackMusicSource,
    FlashbackRenderState,
    FlashbackMusicTrack,
    FlashbackWorkbenchQuery,
    FlashbackWorkbenchSchema,
    FlashbackCaptionPreviewQuery,
    FlashbackCaptionPreviewSchema,
    FlashbackCaptionRequest,
    FlashbackCaptionSchema,
    FlashbackFramingRequest,
    FlashbackFramingSchema,
    FlashbackPhotoOrderRequest,
    FlashbackPhotoOrderSchema,
    FlashbackPhotoParams,
    FlashbackPhotoParamsSchema,
    FlashbackNameRequest,
    FlashbackRenameSchema,
    FlashbackSettingsRequest,
    FlashbackSettingsSchema,
    FlashbackSong,
    FlashbackSongOrderRequest,
    FlashbackSongOrderSchema,
    FlashbackSongQuery,
    FlashbackSongQuerySchema,
    FlashbackSummary,
} from "@pic/common";
import { AppDataSource } from "../db/typeorm.config";
import { Route, Token, UseQueryRunner, runBackgroundTask, sendRangedFile } from "@uxp/bff-common";
import { FastifyReply, FastifyRequest } from "fastify";
import { borderPreviewFile } from "../flashback/flashback-border-images";
import { backdropPreviewFile } from "../flashback/flashback-backdrop-images";
import { cardDraftImage, cardImageFile, stylePreviewFile } from "../flashback/flashback-card-images";
import { DEFAULT_STYLE, STYLE_LOOKS } from "../flashback/flashback-styles";
import { drawCaptionInEllipse, drawCaptionPreview } from "../flashback/flashback-text";
import { outputPath } from "../flashback/flashback-files";
import { createReadStream } from "fs";
import { flashbackRenderService } from "../flashback/flashback-render.service";
import { flashbackService } from "../flashback/flashback.service";
import { picSettingsService } from "../flashback/pic-settings.service";
import { musicService } from "../flashback/music/music.service";

const userOf = (req: FastifyRequest) => (req.user as Token).uuid;
const nameOf = (req: FastifyRequest) => (req.user as Token).username;

/** The Flashback workbench (the user's open project) and the saved projects. */
export class FlashbackController {
    /** `?checkMusic=true` asks the music sources if the songs still exist (the page does it when it opens); plain GETs never call a music source. */
    @Route("get", "/flashback/workbench", { authenticate: true, schema: FlashbackWorkbenchSchema })
    @UseQueryRunner()
    async getWorkbench(req: FastifyRequest<{ Querystring: FlashbackWorkbenchQuery }>): Promise<FlashbackDetail> {
        const workbench = await flashbackService.getWorkbench(userOf(req));
        return req.query.checkMusic ? { ...workbench, songs: await musicService.markMissing(workbench.songs) } : workbench;
    }

    @Route("get", "/flashback/music/sources", { authenticate: true })
    async musicSources(): Promise<FlashbackMusicSource[]> {
        return musicService.sources();
    }

    @Route("get", "/flashback/music/search", { authenticate: true, schema: FlashbackMusicSearchSchema })
    async searchMusic(req: FastifyRequest<{ Querystring: FlashbackMusicSearchQuery }>): Promise<FlashbackMusicTrack[]> {
        return musicService.search(req.query.source, req.query.q, req.query.limit);
    }

    /** The song's audio for the picker's play button: any source, fetched into the music cache the render uses. */
    @Route("get", "/flashback/music/audio", { authenticate: true, schema: FlashbackSongQuerySchema })
    async getMusicAudio(req: FastifyRequest<{ Querystring: FlashbackSongQuery }>, reply: FastifyReply) {
        const { file } = await musicService.ensureFile(req.query.source, req.query.id);
        return sendRangedFile(req, reply, file, await musicService.audioType(file), "song");
    }

    @Route("post", "/flashback/workbench/photos", { authenticate: true, schema: AddFlashbackPhotosSchema })
    @UseQueryRunner({ transactional: true })
    async addPhotos(req: FastifyRequest<{ Body: AddFlashbackPhotosRequest }>): Promise<AddFlashbackPhotosResult> {
        return flashbackService.addPhotos(userOf(req), req.body);
    }

    @Route("put", "/flashback/workbench/photos/order", { authenticate: true, schema: FlashbackPhotoOrderSchema })
    @UseQueryRunner({ transactional: true })
    async setPhotoOrder(req: FastifyRequest<{ Body: FlashbackPhotoOrderRequest }>): Promise<void> {
        await flashbackService.setPhotoOrder(userOf(req), req.body.photoIds);
    }

    /** The order of all items, cards included. */
    @Route("put", "/flashback/workbench/items/order", { authenticate: true, schema: FlashbackItemOrderSchema })
    @UseQueryRunner({ transactional: true })
    async setItemOrder(req: FastifyRequest<{ Body: FlashbackItemOrderRequest }>): Promise<void> {
        await flashbackService.setItemOrder(userOf(req), req.body.itemIds);
    }

    @Route("post", "/flashback/workbench/cards", { authenticate: true, schema: AddFlashbackCardsSchema })
    @UseQueryRunner({ transactional: true })
    async addCards(req: FastifyRequest<{ Body: AddFlashbackCardsRequest }>): Promise<AddFlashbackCardsResult> {
        return flashbackService.addCards(userOf(req), req.body);
    }

    @Route("post", "/flashback/workbench/chapter-cards", { authenticate: true, schema: AddFlashbackChapterCardsSchema })
    @UseQueryRunner({ transactional: true })
    async addChapterCards(req: FastifyRequest<{ Body: AddFlashbackChapterCardsRequest }>): Promise<AddFlashbackCardsResult> {
        return flashbackService.addChapterCards(userOf(req), req.body);
    }

    /** The text a card in front of some photos would get (for the "+" between tiles and "Make chapter"). */
    @Route("post", "/flashback/workbench/card-suggestion", { authenticate: true, schema: FlashbackCardSuggestionSchema })
    @UseQueryRunner()
    async suggestCard(req: FastifyRequest<{ Body: FlashbackCardSuggestionRequest }>): Promise<FlashbackCard> {
        return flashbackService.suggestCard(userOf(req), req.body);
    }

    /** The text of the end card for the whole install (templates). Admin: the Control Panel page of PIC. */
    @Route("get", "/settings/end-card", { authenticate: true, roles: ["admin"] })
    @UseQueryRunner()
    async getEndCard(): Promise<PicEndCardSettingsResponse> {
        return picSettingsService.getEndCard();
    }

    @Route("put", "/settings/end-card", { authenticate: true, roles: ["admin"], schema: PicEndCardSettingsSchema })
    @UseQueryRunner()
    async setEndCard(req: FastifyRequest<{ Body: PicEndCardSettings }>): Promise<PicEndCardSettingsResponse> {
        return picSettingsService.setEndCard(req.body);
    }

    /** Back to the neutral English end card text. */
    @Route("delete", "/settings/end-card", { authenticate: true, roles: ["admin"] })
    @UseQueryRunner()
    async resetEndCard(): Promise<PicEndCardSettingsResponse> {
        return picSettingsService.resetEndCard();
    }

    @Route("put", "/flashback/workbench/cards/:itemId", { authenticate: true, schema: FlashbackItemParamsSchema })
    @UseQueryRunner({ transactional: true })
    async setCard(req: FastifyRequest<{ Params: FlashbackItemParams; Body: FlashbackCard }>): Promise<void> {
        await flashbackService.setCard(userOf(req), req.params.itemId, req.body);
    }

    @Route("post", "/flashback/workbench/cards/remove", { authenticate: true, schema: RemoveFlashbackCardsSchema })
    @UseQueryRunner({ transactional: true })
    async removeCards(req: FastifyRequest<{ Body: RemoveFlashbackCardsRequest }>): Promise<void> {
        await flashbackService.removeCards(userOf(req), req.body.itemIds);
    }

    /** The picture of a card. The URL carries the version of the card (`?v=`), so the browser may keep it for good. */
    @Route("get", "/flashback/cards/:itemId/image/:size", { authenticate: true, schema: FlashbackCardImageSchema })
    @UseQueryRunner()
    async getCardImage(req: FastifyRequest<{ Params: FlashbackCardImageParams }>, reply: FastifyReply) {
        const file = await cardImageFile(userOf(req), req.params.itemId, req.params.size);
        reply.header("Cache-Control", "private, max-age=31536000, immutable").header("Content-Type", "image/jpeg");
        return reply.send(createReadStream(file));
    }

    /** The card as it would look with the text typed so far (not saved): the live preview of the card editor. Not kept by the browser. */
    @Route("get", "/flashback/cards/:itemId/draft/:size", { authenticate: true, schema: FlashbackCardDraftSchema })
    @UseQueryRunner()
    async getCardDraft(req: FastifyRequest<{ Params: FlashbackCardImageParams; Querystring: FlashbackCardDraftQuery }>, reply: FastifyReply) {
        const image = await cardDraftImage(userOf(req), req.params.itemId, req.params.size, req.query);
        reply.header("Cache-Control", "private, no-cache").header("Content-Type", "image/jpeg");
        return reply.send(image);
    }

    /** The caption as it would look in the video (transparent 16:9 picture, in the style of the workbench). Not kept by the browser. */
    @Route("get", "/flashback/workbench/caption-preview", { authenticate: true, schema: FlashbackCaptionPreviewSchema })
    @UseQueryRunner()
    async getCaptionPreview(req: FastifyRequest<{ Querystring: FlashbackCaptionPreviewQuery }>, reply: FastifyReply) {
        const { style, border } = await flashbackService.workbenchLook(userOf(req));
        const { wx, wy, ww, wh } = req.query;
        const visible = wx !== undefined && wy !== undefined && ww !== undefined && wh !== undefined ? { x: wx, y: wy, w: ww, h: wh } : undefined;
        const look = STYLE_LOOKS[style ?? DEFAULT_STYLE].text;
        // With a frame the picture is the shape of its window, as the video draws the text in it.
        const box = flashbackBorderBox(border);
        const [W, H] = [960, Math.round(960 / box.aspect)];
        const image = box.round
            ? await drawCaptionInEllipse(W, H, req.query.text.trim(), look, req.query.position)
            : await drawCaptionPreview(W, H, req.query.text.trim(), look, req.query.position, visible);
        reply.header("Cache-Control", "private, no-cache").header("Content-Type", "image/png");
        return reply.send(image);
    }

    /** A style on the Flashback's own content, for the style picker. Not kept by the browser: the cards and photos can change. */
    @Route("get", "/flashbacks/:id/styles/:style/preview", { authenticate: true, schema: FlashbackStylePreviewSchema })
    @UseQueryRunner()
    async getStylePreview(req: FastifyRequest<{ Params: FlashbackStylePreviewParams }>, reply: FastifyReply) {
        const file = await stylePreviewFile(userOf(req), req.params.id, req.params.style);
        reply.header("Cache-Control", "private, no-cache").header("Content-Type", "image/jpeg");
        return reply.send(createReadStream(file));
    }

    /** A frame on the Flashback's own first photo, for the frame picker (`key` = `none` or `shape-material-1|0`). */
    @Route("get", "/flashbacks/:id/borders/:key/preview", { authenticate: true, schema: FlashbackBorderPreviewSchema })
    @UseQueryRunner()
    async getBorderPreview(req: FastifyRequest<{ Params: FlashbackBorderPreviewParams }>, reply: FastifyReply) {
        const file = await borderPreviewFile(userOf(req), req.params.id, req.params.key);
        reply.header("Cache-Control", "private, no-cache").header("Content-Type", "image/jpeg");
        return reply.send(createReadStream(file));
    }

    /** An effect around the Flashback's own frame, on its first photo(s), for the effect picker (`key` = `none` or `<id>-1|0`). */
    @Route("get", "/flashbacks/:id/backdrops/:key/preview", { authenticate: true, schema: FlashbackBackdropPreviewSchema })
    @UseQueryRunner()
    async getBackdropPreview(req: FastifyRequest<{ Params: FlashbackBackdropPreviewParams }>, reply: FastifyReply) {
        const file = await backdropPreviewFile(userOf(req), req.params.id, req.params.key);
        reply.header("Cache-Control", "private, no-cache").header("Content-Type", "image/jpeg");
        return reply.send(createReadStream(file));
    }

    @Route("put", "/flashback/workbench/photos/:photoId/framing", { authenticate: true, schema: FlashbackFramingSchema })
    @UseQueryRunner({ transactional: true })
    async setFraming(req: FastifyRequest<{ Params: FlashbackPhotoParams; Body: FlashbackFramingRequest }>): Promise<void> {
        await flashbackService.setFraming(userOf(req), req.params.photoId, req.body);
    }

    @Route("put", "/flashback/workbench/photos/:photoId/caption", { authenticate: true, schema: FlashbackCaptionSchema })
    @UseQueryRunner({ transactional: true })
    async setCaption(req: FastifyRequest<{ Params: FlashbackPhotoParams; Body: FlashbackCaptionRequest }>): Promise<void> {
        await flashbackService.setCaption(userOf(req), req.params.photoId, req.body);
    }

    /** Several at once: one request instead of one per photo. */
    @Route("post", "/flashback/workbench/photos/remove", { authenticate: true, schema: AddFlashbackPhotosSchema })
    @UseQueryRunner({ transactional: true })
    async removePhotos(req: FastifyRequest<{ Body: AddFlashbackPhotosRequest }>): Promise<void> {
        await flashbackService.removePhotos(userOf(req), req.body.photoIds);
    }

    @Route("delete", "/flashback/workbench/photos/:photoId", { authenticate: true, schema: FlashbackPhotoParamsSchema })
    @UseQueryRunner({ transactional: true })
    async removePhoto(req: FastifyRequest<{ Params: FlashbackPhotoParams }>): Promise<void> {
        await flashbackService.removePhoto(userOf(req), req.params.photoId);
    }

    @Route("put", "/flashback/workbench/settings", { authenticate: true, schema: FlashbackSettingsSchema })
    @UseQueryRunner()
    async setSettings(req: FastifyRequest<{ Body: FlashbackSettingsRequest }>): Promise<void> {
        await flashbackService.setSettings(userOf(req), req.body);
    }

    @Route("post", "/flashback/workbench/songs", { authenticate: true, schema: AddFlashbackSongSchema })
    @UseQueryRunner()
    async addSong(req: FastifyRequest<{ Body: FlashbackSong }>): Promise<void> {
        await flashbackService.addSong(userOf(req), req.body);
    }

    @Route("put", "/flashback/workbench/songs/order", { authenticate: true, schema: FlashbackSongOrderSchema })
    @UseQueryRunner()
    async setSongOrder(req: FastifyRequest<{ Body: FlashbackSongOrderRequest }>): Promise<void> {
        await flashbackService.setSongOrder(userOf(req), req.body.songs);
    }

    /** The song is named in the query (`?source=&id=`): a song id can hold any character. */
    @Route("delete", "/flashback/workbench/songs", { authenticate: true, schema: FlashbackSongQuerySchema })
    @UseQueryRunner()
    async removeSong(req: FastifyRequest<{ Querystring: FlashbackSongQuery }>): Promise<void> {
        await flashbackService.removeSong(userOf(req), req.query);
    }

    @Route("put", "/flashbacks/:id/name", { authenticate: true, schema: FlashbackRenameSchema })
    @UseQueryRunner()
    async rename(req: FastifyRequest<{ Params: FlashbackIdParams; Body: FlashbackNameRequest }>): Promise<FlashbackDetail> {
        return flashbackService.rename(userOf(req), req.params.id, req.body.name);
    }

    /** Puts the project back to what the last preview was made from ("Undo changes"). */
    @Route("post", "/flashback/workbench/restore-preview", { authenticate: true })
    @UseQueryRunner({ transactional: true })
    async restorePreview(req: FastifyRequest): Promise<FlashbackDetail> {
        return flashbackService.restorePreview(userOf(req));
    }

    @Route("post", "/flashback/workbench/clear", { authenticate: true })
    @UseQueryRunner({ transactional: true })
    async clear(req: FastifyRequest): Promise<FlashbackDetail> {
        return flashbackService.clear(userOf(req));
    }

    /** Starts a new project and makes it the active one. */
    @Route("post", "/flashbacks", { authenticate: true, schema: FlashbackCreateSchema })
    @UseQueryRunner({ transactional: true })
    async create(req: FastifyRequest<{ Body: FlashbackCreateRequest | undefined }>): Promise<FlashbackDetail> {
        return flashbackService.create(userOf(req), req.body?.name);
    }

    @Route("get", "/flashbacks", { authenticate: true })
    @UseQueryRunner()
    async list(req: FastifyRequest): Promise<FlashbackSummary[]> {
        return flashbackService.list(userOf(req));
    }

    @Route("get", "/flashbacks/:id", { authenticate: true, schema: FlashbackIdParamsSchema })
    @UseQueryRunner()
    async getOne(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<FlashbackDetail> {
        return flashbackService.getFlashback(userOf(req), req.params.id);
    }

    @Route("post", "/flashbacks/:id/open", { authenticate: true, schema: FlashbackIdParamsSchema })
    @UseQueryRunner({ transactional: true })
    async open(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<FlashbackDetail> {
        return flashbackService.open(userOf(req), req.params.id);
    }

    /** A copy of the project, which becomes the active one. */
    @Route("post", "/flashbacks/:id/duplicate", { authenticate: true, schema: FlashbackIdParamsSchema })
    @UseQueryRunner({ transactional: true })
    async duplicate(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<FlashbackDetail> {
        return flashbackService.duplicate(userOf(req), req.params.id);
    }

    @Route("delete", "/flashbacks/:id", { authenticate: true, schema: FlashbackIdParamsSchema })
    @UseQueryRunner()
    async delete(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<void> {
        await flashbackService.delete(userOf(req), req.params.id);
    }

    /** Queues a render of the workbench; the progress comes on `flashback_render`. `preview` is the small draft that stays in PIC, `render` the full video. */
    @Route("post", "/flashback/workbench/render", { authenticate: true })
    @UseQueryRunner()
    async renderWorkbench(req: FastifyRequest): Promise<FlashbackRenderState> {
        return flashbackRenderService.enqueue(userOf(req), nameOf(req), null, "full");
    }

    @Route("post", "/flashback/workbench/preview", { authenticate: true })
    @UseQueryRunner()
    async previewWorkbench(req: FastifyRequest): Promise<FlashbackRenderState> {
        return flashbackRenderService.enqueue(userOf(req), nameOf(req), null, "draft");
    }

    @Route("post", "/flashbacks/:id/render", { authenticate: true, schema: FlashbackIdParamsSchema })
    @UseQueryRunner()
    async render(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<FlashbackRenderState> {
        return flashbackRenderService.enqueue(userOf(req), nameOf(req), req.params.id, "full");
    }

    @Route("post", "/flashbacks/:id/preview", { authenticate: true, schema: FlashbackIdParamsSchema })
    @UseQueryRunner()
    async preview(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<FlashbackRenderState> {
        return flashbackRenderService.enqueue(userOf(req), nameOf(req), req.params.id, "draft");
    }

    /** Stops a waiting or running render (`render`: the full video) of the project. */
    @Route("post", "/flashbacks/:id/render/cancel", { authenticate: true, schema: FlashbackIdParamsSchema })
    async cancelRender(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<FlashbackRenderState> {
        return flashbackRenderService.cancel(userOf(req), req.params.id, "full");
    }

    @Route("post", "/flashbacks/:id/preview/cancel", { authenticate: true, schema: FlashbackIdParamsSchema })
    async cancelPreview(req: FastifyRequest<{ Params: FlashbackIdParams }>): Promise<FlashbackRenderState> {
        return flashbackRenderService.cancel(userOf(req), req.params.id, "draft");
    }

    /**
     * The draft video, with range requests so the player can seek. Only the owner gets it.
     * No `@UseQueryRunner`: the reply resolves only when the whole video is sent, and a player keeps the connection open, so the
     * database connection is borrowed just for the owner check and given back before the streaming starts.
     */
    @Route("get", "/flashback/:id/preview.mp4", { authenticate: true, schema: FlashbackIdParamsSchema })
    async getPreview(req: FastifyRequest<{ Params: FlashbackIdParams }>, reply: FastifyReply) {
        const fb = await runBackgroundTask(AppDataSource, () => flashbackService.findOwn(userOf(req), req.params.id));
        return sendRangedFile(req, reply, outputPath(fb.id, "draft"), "video/mp4", "preview");
    }
}
