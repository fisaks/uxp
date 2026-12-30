import {
    AddFlashbackCardsRequest,
    AddFlashbackCardsResult,
    AddFlashbackChapterCardsRequest,
    FlashbackCardSuggestionRequest,
    AddFlashbackPhotosRequest,
    AddFlashbackPhotosResult,
    FlashbackBorder,
    FlashbackCard,
    FlashbackDetail,
    FlashbackCaption,
    FlashbackCaptionRequest,
    FlashbackFramingRequest,
    FlashbackStyleId,
    FlashbackItem,
    FlashbackPhotoFraming,
    FlashbackPreviewInfo,
    FlashbackRenderMode,
    FlashbackSettingsRequest,
    FlashbackSong,
    FlashbackSongQuery,
    FlashbackSummary,
    FlashbackVideoInfo,
} from "@pic/common";
import { AppErrorV2, AppLogger } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { randomInt } from "crypto";
import { DateTime } from "luxon";
import { In, IsNull } from "typeorm";
import { FlashbackEntity, FlashbackPreviewSnapshot } from "../db/entities/FlashbackEntity";
import { FlashbackPhotoEntity } from "../db/entities/FlashbackPhotoEntity";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { albumPhotoRepo, albumRepo, flashbackPhotoRepo, flashbackRepo, photoRepo } from "../db/repositories";
import { toTimelinePhoto } from "../library/photo-view";
import { fileExists, outputPath, removeOutputs } from "./flashback-files";
import { cardBackgroundPhoto, cardVersion } from "./flashback-card";
import { ChapterItem, chooseGranularity, endCardFrom, openingCard, planChapterCards, suggestCardText } from "./flashback-chapters";
import { picSettingsService } from "./pic-settings.service";
import { settingsHash } from "./flashback-hash";
import { hasTwoOvals, screensOf } from "./flashback-pairs";
import { computeTiming } from "./flashback-timing";
import { vidClient } from "./vid/vid-client";

const notFound = () =>
    new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such Flashback", params: { resource: "flashback" } });

/** An item of a Flashback that is shown now: a photo (not in the trash) or a card. `framing` is set for a photo that is not framed the usual way. */
export type LiveItem = { id: number; photo: PhotoEntity | null; card: FlashbackCard | null; framing?: FlashbackPhotoFraming; caption?: FlashbackCaption };

/** A card as stored: the texts trimmed, an empty subline left out. */
const cleanCard = (card: FlashbackCard): FlashbackCard => {
    const title = card.title.trim();
    const subline = card.subline?.trim();
    if (!title) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "A card needs a title" });
    return subline ? { title, subline } : { title };
};

const newSeed = (): number => randomInt(0, 2 ** 32);

const songKey = (s: FlashbackSongQuery) => `${s.source}\u0000${s.id}`;

class FlashbackService {
    private async findActive(userId: string): Promise<FlashbackEntity | null> {
        return flashbackRepo().findOne({ where: { createdBy: userId, active: true }, order: { id: "ASC" } });
    }

    private async createEmpty(userId: string, name?: string): Promise<FlashbackEntity> {
        const day = DateTime.now().toISODate();
        return flashbackRepo().save(
            new FlashbackEntity({
                createdBy: userId,
                active: true,
                name: name?.trim() || `Flashback ${day}`,
                slotSec: null,
                seed: newSeed(),
                songs: [],
                outputHeight: 1080,
            })
        );
    }

    /** The user's active project; an empty one is made on the first call (and after the active one was deleted). */
    private async getOpen(userId: string): Promise<FlashbackEntity> {
        return (await this.findActive(userId)) ?? this.createEmpty(userId);
    }

    /** A project with nothing in it and no video: not worth keeping when the user moves on to another. */
    private async isUnused(fb: FlashbackEntity): Promise<boolean> {
        return fb.songs.length === 0 && !fb.vidClipId && !(await flashbackPhotoRepo().existsBy({ flashbackId: fb.id }));
    }

    /** Takes the active mark off the current project (an unused one is deleted instead), before another becomes active. */
    private async retireActive(userId: string, exceptId?: number): Promise<void> {
        const current = await this.findActive(userId);
        if (!current || current.id === exceptId) return;
        if (await this.isUnused(current)) {
            await flashbackRepo().delete({ id: current.id });
            await removeOutputs(current.id);
        } else {
            await flashbackRepo().update({ id: current.id }, { active: false });
        }
    }

    async findOwn(userId: string, id: number): Promise<FlashbackEntity> {
        const fb = await flashbackRepo().findOneBy({ id, createdBy: userId });
        if (!fb) throw notFound();
        return fb;
    }

    private async touch(id: number): Promise<void> {
        await flashbackRepo().query("UPDATE `flashbacks` SET `updatedAt` = CURRENT_TIMESTAMP WHERE `id` = ?", [id]);
    }

    /** The items of a project in order: photos without the ones in the trash, and cards. */
    async liveItems(flashbackId: number): Promise<LiveItem[]> {
        const rows = await flashbackPhotoRepo().find({ where: { flashbackId }, order: { position: "ASC", id: "ASC" } });
        const photoIds = rows.flatMap((r) => r.photoId ?? []);
        const photos = new Map((photoIds.length ? await photoRepo().find({ where: { id: In(photoIds) } }) : []).map((p) => [p.id, p]));
        return rows.flatMap((r): LiveItem[] => {
            if (r.card) return [{ id: r.id, photo: null, card: r.card }];
            const photo = photos.get(r.photoId ?? 0);
            if (!photo) return [];
            const framed = r.fit || r.focusX !== null || r.focusY !== null;
            return [{ id: r.id, photo, card: null, framing: framed ? { photoId: photo.id, fit: r.fit, focusX: r.focusX, focusY: r.focusY } : undefined, caption: r.caption ?? undefined }];
        });
    }

    /** Gives the rows of a project the positions 0, 1, 2... in the order of `rowIds` (every row of the project must be in it). */
    private async renumber(flashbackId: number, rowIds: number[]): Promise<void> {
        if (!rowIds.length) return;
        const cases = rowIds.map(() => "WHEN ? THEN ?").join(" ");
        const params = [...rowIds.flatMap((id, i) => [id, i]), flashbackId, ...rowIds];
        await flashbackPhotoRepo().query(
            `UPDATE \`flashback_photos\` SET \`position\` = CASE \`id\` ${cases} END WHERE \`flashbackId\` = ? AND \`id\` IN (${rowIds.map(() => "?").join(",")})`,
            params
        );
    }

    /** The ids of all rows of a project in order, the ones in the trash included. */
    private async rowIdsInOrder(flashbackId: number): Promise<number[]> {
        const rows = await flashbackPhotoRepo().find({ select: { id: true }, where: { flashbackId }, order: { position: "ASC", id: "ASC" } });
        return rows.map((r) => r.id);
    }

    private async detail(fb: FlashbackEntity): Promise<FlashbackDetail> {
        const items = await this.liveItems(fb.id);
        const photos = items.flatMap((i) => i.photo ?? []);
        const total = await flashbackPhotoRepo().countBy({ flashbackId: fb.id });
        // `photoCount` is what the slot is shared by: items, or screens with two ovals.
        const timing = computeTiming({ photoCount: screensOf(items, fb.border).length, songSecs: fb.songs.map((s) => s.durationSec), slotSec: fb.slotSec });
        const video = await this.videoInfo(fb, items);
        return {
            id: fb.id,
            name: fb.name,
            active: fb.active,
            slotSec: fb.slotSec,
            seed: fb.seed,
            outputHeight: fb.outputHeight,
            vidClipId: video?.clipId ?? null,
            video,
            photos: photos.map(toTimelinePhoto),
            items: items.map(
                (i, index): FlashbackItem =>
                    i.card
                        ? { id: i.id, kind: "card", card: i.card, version: cardVersion(i.card, fb.style, cardBackgroundPhoto(items, index)) }
                        : { id: i.id, kind: "photo", photoId: i.photo!.id }
            ),
            style: fb.style,
            border: fb.border,
            backdrop: fb.backdrop,
            framing: items.flatMap((i) => i.framing ?? []),
            captions: items.flatMap((i) => (i.caption && i.photo ? [{ photoId: i.photo.id, ...i.caption }] : [])),
            trashedCount: total - items.length,
            songs: fb.songs,
            timing,
            preview: await this.previewInfo(fb, items),
        };
    }

    /** What a render of the project would be made from now. */
    hashOf(fb: FlashbackEntity, items: LiveItem[], mode: FlashbackRenderMode): string {
        return settingsHash({
            mode,
            items: items.map((i) => (i.card ? { card: i.card } : { id: i.photo!.id, version: toTimelinePhoto(i.photo!).sha256, framing: i.framing, caption: i.caption })),
            style: fb.style,
            border: fb.border,
            backdrop: fb.backdrop,
            songs: fb.songs,
            slotSec: fb.slotSec,
            seed: fb.seed,
            outputHeight: fb.outputHeight,
        });
    }

    /**
     * The clip of the last render. VID is asked whether it still exists: gone (NOT_FOUND) clears the link, so the page shows "removed in VID";
     * VID not reachable keeps the link as stored (`checked: false`), this call never fails because of it.
     */
    private async videoInfo(fb: FlashbackEntity, items: LiveItem[]): Promise<FlashbackVideoInfo | null> {
        if (!fb.vidClipId) return null;
        let checked = true;
        try {
            await vidClient.getClip(fb.vidClipId);
        } catch (error) {
            if ((error as { code?: string }).code === ErrorCodes.NOT_FOUND) {
                await flashbackRepo().update({ id: fb.id }, { vidClipId: null, renderedSettingsHash: null });
                return null;
            }
            AppLogger.warn(undefined, { message: `[Flashback] VID could not be asked about the clip of ${fb.id}`, error });
            checked = false;
        }
        return { clipId: fb.vidClipId, outOfDate: fb.renderedSettingsHash !== this.hashOf(fb, items, "full"), checked };
    }

    private async previewInfo(fb: FlashbackEntity, items: LiveItem[]): Promise<FlashbackPreviewInfo> {
        const available = fb.previewSettingsHash !== null && (await fileExists(outputPath(fb.id, "draft")));
        const outOfDate = available && fb.previewSettingsHash !== this.hashOf(fb, items, "draft");
        return { available, outOfDate, restorable: outOfDate && fb.previewSnapshot !== null };
    }

    /** The project (the user's workbench when `id` is null) and its items as they are now, for a render. `photos` are the photos among them, `framing` theirs by photo id. */
    async snapshot(
        userId: string,
        id: number | null
    ): Promise<{ fb: FlashbackEntity; items: LiveItem[]; photos: PhotoEntity[]; framing: Map<number, FlashbackPhotoFraming> }> {
        const fb = id === null ? await this.getOpen(userId) : await this.findOwn(userId, id);
        const items = await this.liveItems(fb.id);
        return {
            fb,
            items,
            photos: items.flatMap((i) => i.photo ?? []),
            framing: new Map(items.flatMap((i) => (i.framing ? [[i.framing.photoId, i.framing] as const] : []))),
        };
    }

    /** What a preview of these items is made from, for "Undo changes". */
    previewSnapshotOf(fb: FlashbackEntity, items: LiveItem[]): FlashbackPreviewSnapshot {
        const framed = items.flatMap((i) => i.framing ?? []);
        return {
            photoIds: items.flatMap((i) => i.photo?.id ?? []),
            items: items.map((i) =>
                i.card
                    ? { card: i.card }
                    : { photoId: i.photo!.id, fit: i.framing?.fit ?? false, focusX: i.framing?.focusX ?? null, focusY: i.framing?.focusY ?? null, ...(i.caption ? { caption: i.caption } : {}) }
            ),
            style: fb.style,
            border: fb.border,
            backdrop: fb.backdrop,
            songs: fb.songs,
            slotSec: fb.slotSec,
            seed: fb.seed,
            framing: framed,
        };
    }

    /** The style and the frame of the user's workbench (null = the default style, no frame), for the caption preview. */
    async workbenchLook(userId: string): Promise<{ style: FlashbackStyleId | null; border: FlashbackBorder | null }> {
        const fb = await this.getOpen(userId);
        return { style: fb.style, border: fb.border };
    }

    async getWorkbench(userId: string): Promise<FlashbackDetail> {
        return this.detail(await this.getOpen(userId));
    }

    async getFlashback(userId: string, id: number): Promise<FlashbackDetail> {
        return this.detail(await this.findOwn(userId, id));
    }

    /** Appends photos at the end of the workbench (in front of the cards that close it), in the order given; the ones already in the project are left where they are. Unknown and trashed photos are skipped. */
    async addPhotos(userId: string, req: AddFlashbackPhotosRequest): Promise<AddFlashbackPhotosResult> {
        const fb = await this.getOpen(userId);
        const found = new Map((await photoRepo().find({ where: { id: In(req.photoIds) } })).map((p) => [p.id, p]));
        const photos = req.photoIds.filter((id) => found.has(id));
        const skipped = req.photoIds.length - photos.length;
        const rows = await flashbackPhotoRepo().find({ select: { photoId: true, position: true }, where: { flashbackId: fb.id } });
        const there = new Set(rows.map((r) => r.photoId));
        const fresh = photos.filter((id) => !there.has(id));
        const nextPosition = rows.reduce((max, r) => Math.max(max, r.position + 1), 0);
        if (fresh.length) {
            // The cards after the last photo (the end card) stay at the end: the new photos go in front of them.
            const items = await this.liveItems(fb.id);
            const lastPhoto = items.map((i) => i.photo !== null).lastIndexOf(true);
            const endCardId = lastPhoto >= 0 ? items[lastPhoto + 1]?.id : undefined;
            const result = await flashbackPhotoRepo().insert(fresh.map((photoId, i) => ({ flashbackId: fb.id, photoId, card: null, position: nextPosition + i })));
            if (endCardId !== undefined) {
                const added = new Set(result.identifiers.map((x) => (x as { id: number }).id));
                const order = (await this.rowIdsInOrder(fb.id)).filter((id) => !added.has(id));
                order.splice(order.indexOf(endCardId), 0, ...result.identifiers.map((x) => (x as { id: number }).id));
                await this.renumber(fb.id, order);
            }
            await this.touch(fb.id);
        }
        return {
            flashbackName: fb.name ?? "Flashback",
            added: fresh.length,
            skipped,
            alreadyThere: photos.length - fresh.length,
            addedPhotoIds: fresh,
        };
    }

    /** Sets how a photo is framed in the workbench. No framing at all (not fit, no focus) puts it back to the usual cut around the centre. */
    async setFraming(userId: string, photoId: number, req: FlashbackFramingRequest): Promise<void> {
        const fb = await this.getOpen(userId);
        const result = await flashbackPhotoRepo().update(
            { flashbackId: fb.id, photoId },
            { fit: req.fit, focusX: req.fit ? null : req.focusX, focusY: req.fit ? null : req.focusY }
        );
        if (!result.affected) throw notFound();
        await this.touch(fb.id);
    }

    /** Sets the text over a photo in the workbench; an empty text takes it away. */
    async setCaption(userId: string, photoId: number, req: FlashbackCaptionRequest): Promise<void> {
        const fb = await this.getOpen(userId);
        const text = req.text.trim();
        const result = await flashbackPhotoRepo().update({ flashbackId: fb.id, photoId }, { caption: text ? { text, position: req.position } : null });
        if (!result.affected) throw notFound();
        await this.touch(fb.id);
    }

    async removePhoto(userId: string, photoId: number): Promise<void> {
        const fb = await this.getOpen(userId);
        await flashbackPhotoRepo().delete({ flashbackId: fb.id, photoId });
        await this.touch(fb.id);
    }

    /** Takes several photos out at once (a selection). */
    async removePhotos(userId: string, photoIds: number[]): Promise<void> {
        const fb = await this.getOpen(userId);
        if (!photoIds.length) return;
        await flashbackPhotoRepo().delete({ flashbackId: fb.id, photoId: In(photoIds) });
        await this.touch(fb.id);
    }

    /**
     * Sets the order of the photos. The list must be exactly the photos in the project. The cards stay at the places they have among the items:
     * the photos fill the other places in the order given.
     */
    async setPhotoOrder(userId: string, photoIds: number[]): Promise<void> {
        const fb = await this.getOpen(userId);
        const items = await this.liveItems(fb.id);
        const live = new Map(items.flatMap((i) => (i.photo ? [[i.photo.id, i.id] as const] : [])));
        if (live.size !== photoIds.length || photoIds.some((id) => !live.has(id))) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The photo list changed, reload and try again" });
        }
        const next = [...photoIds];
        await this.applyItemOrder(
            fb.id,
            items.map((i) => (i.card ? i.id : live.get(next.shift()!)!))
        );
    }

    /** Sets the order of all items (photos and cards). The list must be exactly the items in the project. */
    async setItemOrder(userId: string, itemIds: number[]): Promise<void> {
        const fb = await this.getOpen(userId);
        const live = new Set((await this.liveItems(fb.id)).map((i) => i.id));
        if (live.size !== itemIds.length || itemIds.some((id) => !live.has(id))) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The item list changed, reload and try again" });
        }
        await this.applyItemOrder(fb.id, itemIds);
    }

    /** Stores the order of the shown items; the ones in the trash keep to the end. */
    private async applyItemOrder(flashbackId: number, liveIds: number[]): Promise<void> {
        const shown = new Set(liveIds);
        const trashed = (await this.rowIdsInOrder(flashbackId)).filter((id) => !shown.has(id));
        await this.renumber(flashbackId, [...liveIds, ...trashed]);
        await this.touch(flashbackId);
    }

    /** Makes cards, each before the item it names (null: at the end). Cards before the same item keep the order given. */
    async addCards(userId: string, req: AddFlashbackCardsRequest): Promise<AddFlashbackCardsResult> {
        const fb = await this.getOpen(userId);
        const order = await this.rowIdsInOrder(fb.id);
        const known = new Set(order);
        if (req.cards.some((c) => c.beforeItemId !== null && !known.has(c.beforeItemId))) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The item list changed, reload and try again" });
        }
        const itemIds: number[] = [];
        const before = new Map<number | null, number[]>();
        for (const { card, beforeItemId } of req.cards) {
            const result = await flashbackPhotoRepo().insert({ flashbackId: fb.id, photoId: null, card: cleanCard(card), position: order.length + itemIds.length });
            const id = (result.identifiers[0] as { id: number }).id;
            itemIds.push(id);
            before.set(beforeItemId, [...(before.get(beforeItemId) ?? []), id]);
        }
        await this.renumber(fb.id, [...order.flatMap((id) => [...(before.get(id) ?? []), id]), ...(before.get(null) ?? [])]);
        await this.touch(fb.id);
        return { itemIds };
    }

    /**
     * "Add chapter cards": cards from the dates and the album names, in the language of the user, where a chapter has none yet.
     * `opening` / `end` add the opening card (name and years) and the end card (the install's text) when the Flashback has none there.
     */
    async addChapterCards(userId: string, req: AddFlashbackChapterCardsRequest): Promise<AddFlashbackCardsResult> {
        const fb = await this.getOpen(userId);
        const items = await this.liveItems(fb.id);
        const photoIds = items.flatMap((i) => (i.photo ? [i.photo.id] : []));
        const links = photoIds.length ? await albumPhotoRepo().find({ where: { photoId: In(photoIds) } }) : [];
        const albumIdsOf = new Map<number, number[]>();
        for (const l of links) albumIdsOf.set(l.photoId, [...(albumIdsOf.get(l.photoId) ?? []), l.albumId]);
        const albums = links.length ? await albumRepo().find({ where: { id: In([...new Set(links.map((l) => l.albumId))]) } }) : [];
        const chapterItems: ChapterItem[] = items.map((i) => ({
            itemId: i.id,
            photo: i.photo ? { itemId: i.id, takenAt: i.photo.takenAt, albumIds: albumIdsOf.get(i.photo.id) ?? [] } : null,
        }));
        const locale = Intl.DateTimeFormat.supportedLocalesOf([req.locale])[0] ?? "en";
        const end = req.end ? endCardFrom(await picSettingsService.getEndCard(), req.name.trim(), locale, DateTime.now()) : undefined;
        const plan = planChapterCards(
            chapterItems,
            { locale, albumNames: new Map(albums.map((a) => [a.id, a.name])) },
            { opening: req.opening ? { name: fb.name ?? "Flashback" } : undefined, end }
        );
        if (!plan.length) return { itemIds: [] };
        return this.addCards(userId, { cards: plan.map((p) => ({ card: p.card, beforeItemId: p.beforeItemId })) });
    }

    /** The text a card in front of some photos would get: their shared album name (the date as subline), else their date. Cards among the ids are ignored. */
    async suggestCard(userId: string, req: FlashbackCardSuggestionRequest): Promise<FlashbackCard> {
        const fb = await this.getOpen(userId);
        if (req.end) {
            const locale = Intl.DateTimeFormat.supportedLocalesOf([req.locale])[0] ?? "en";
            return endCardFrom(await picSettingsService.getEndCard(), (req.name ?? "").trim(), locale, DateTime.now());
        }
        const items = await this.liveItems(fb.id);
        const wanted = new Set(req.itemIds);
        const photos = items.flatMap((i) => (wanted.has(i.id) && i.photo ? [i.photo] : []));
        if (!photos.length) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "There are no photos to suggest a text for" });
        // The rules of "Add chapter cards": the date level comes from the whole Flashback, and a card in front of the first photo is the opening card.
        const everyPhoto = items.flatMap((i) => (i.photo ? [i.photo] : []));
        const links = await albumPhotoRepo().find({ where: { photoId: In(everyPhoto.map((p) => p.id)) } });
        const albums = links.length ? await albumRepo().find({ where: { id: In([...new Set(links.map((l) => l.albumId))]) } }) : [];
        const asChapterPhoto = (p: (typeof everyPhoto)[number]) => ({ itemId: 0, takenAt: p.takenAt, albumIds: links.filter((l) => l.photoId === p.id).map((l) => l.albumId) });
        const locale = Intl.DateTimeFormat.supportedLocalesOf([req.locale])[0] ?? "en";
        if (items[0]?.photo && wanted.has(items[0].id)) return openingCard(fb.name ?? "Flashback", everyPhoto.map(asChapterPhoto), locale);
        return suggestCardText(photos.map(asChapterPhoto), { locale, granularity: chooseGranularity(everyPhoto.map(asChapterPhoto)), albumNames: new Map(albums.map((a) => [a.id, a.name])) });
    }

    async setCard(userId: string, itemId: number, card: FlashbackCard): Promise<void> {
        const fb = await this.getOpen(userId);
        const row = await flashbackPhotoRepo().findOneBy({ id: itemId, flashbackId: fb.id });
        if (!row?.card) throw notFound();
        await flashbackPhotoRepo().update({ id: row.id }, { card: cleanCard(card) });
        await this.touch(fb.id);
    }

    /** Takes cards out (photos go through `removePhotos`); ids that are not cards of the project are left alone. */
    async removeCards(userId: string, itemIds: number[]): Promise<void> {
        const fb = await this.getOpen(userId);
        await flashbackPhotoRepo().delete({ flashbackId: fb.id, id: In(itemIds), photoId: IsNull() });
        await this.touch(fb.id);
    }

    async setSettings(userId: string, req: FlashbackSettingsRequest): Promise<void> {
        const fb = await this.getOpen(userId);
        const change: Partial<FlashbackEntity> = {};
        if (req.slotSec !== undefined) change.slotSec = req.slotSec;
        if (req.reshuffle) change.seed = newSeed();
        else if (req.seed !== undefined) change.seed = req.seed;
        if (req.outputHeight !== undefined) change.outputHeight = req.outputHeight;
        if (req.style !== undefined) change.style = req.style;
        if (req.border !== undefined) change.border = req.border;
        if (req.backdrop !== undefined) change.backdrop = req.backdrop;
        if (Object.keys(change).length) await flashbackRepo().update({ id: fb.id }, change);
    }

    async addSong(userId: string, song: FlashbackSong): Promise<void> {
        const fb = await this.getOpen(userId);
        if (!(song.durationSec > 0)) {
            throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "A song needs a length to be used" });
        }
        if (fb.songs.some((s) => songKey(s) === songKey(song))) {
            throw new AppErrorV2({ code: ErrorCodes.ALREADY_EXISTS, message: "The song is already in the Flashback" });
        }
        const { missing: _missing, ...stored } = song;
        await flashbackRepo().update({ id: fb.id }, { songs: [...fb.songs, stored] });
    }

    async removeSong(userId: string, key: FlashbackSongQuery): Promise<void> {
        const fb = await this.getOpen(userId);
        await flashbackRepo().update({ id: fb.id }, { songs: fb.songs.filter((s) => songKey(s) !== songKey(key)) });
    }

    /** Sets the order of the songs. The list must be exactly the songs in the project. */
    async setSongOrder(userId: string, keys: FlashbackSongQuery[]): Promise<void> {
        const fb = await this.getOpen(userId);
        const byKey = new Map(fb.songs.map((s) => [songKey(s), s]));
        if (byKey.size !== keys.length || keys.some((k) => !byKey.has(songKey(k))) || new Set(keys.map(songKey)).size !== keys.length) {
            throw new AppErrorV2({ code: ErrorCodes.CONFLICT, message: "The song list changed, reload and try again" });
        }
        await flashbackRepo().update({ id: fb.id }, { songs: keys.map((k) => byKey.get(songKey(k))!) });
    }

    /**
     * Puts the active project back to what its last preview was made from: photos and cards in that order, songs, seconds per photo, effects, style and frame (not the resolution).
     * Photos that are gone or in the trash since are left out.
     */
    async restorePreview(userId: string): Promise<FlashbackDetail> {
        const fb = await this.getOpen(userId);
        const snapshot = fb.previewSnapshot;
        if (!snapshot) throw new AppErrorV2({ code: ErrorCodes.INVALID_STATE, message: "There is no preview to go back to" });
        // Snapshots made before cards existed have photoIds and framing only.
        const items =
            snapshot.items ??
            snapshot.photoIds.map((photoId) => {
                const f = snapshot.framing?.find((x) => x.photoId === photoId);
                return { photoId, fit: f?.fit ?? false, focusX: f?.focusX ?? null, focusY: f?.focusY ?? null, caption: null as FlashbackCaption | null };
            });
        const photoIds = items.flatMap((i) => ("photoId" in i ? i.photoId : []));
        const alive = new Set((photoIds.length ? await photoRepo().find({ select: { id: true }, where: { id: In(photoIds) } }) : []).map((p) => p.id));
        const kept = items.filter((i) => !("photoId" in i) || alive.has(i.photoId));
        await flashbackPhotoRepo().delete({ flashbackId: fb.id });
        if (kept.length)
            await flashbackPhotoRepo().insert(
                kept.map((i, position) =>
                    "photoId" in i
                        ? { flashbackId: fb.id, photoId: i.photoId, card: null, position, fit: i.fit, focusX: i.focusX, focusY: i.focusY, caption: i.caption ?? null }
                        : { flashbackId: fb.id, photoId: null, card: i.card, position }
                )
            );
        await flashbackRepo().update(
            { id: fb.id },
            { songs: snapshot.songs, slotSec: snapshot.slotSec, seed: snapshot.seed, style: snapshot.style ?? null, border: snapshot.border ?? null, backdrop: snapshot.backdrop ?? null }
        );
        await this.touch(fb.id);
        return this.getFlashback(userId, fb.id);
    }

    /** Gives a project a name. */
    async rename(userId: string, id: number, name: string): Promise<FlashbackDetail> {
        const fb = await this.findOwn(userId, id);
        await flashbackRepo().update({ id: fb.id }, { name: name.trim() });
        return this.getFlashback(userId, fb.id);
    }

    /** Takes every photo and song out of the active project; its name, settings and video link stay. */
    async clear(userId: string): Promise<FlashbackDetail> {
        const fb = await this.getOpen(userId);
        await flashbackPhotoRepo().delete({ flashbackId: fb.id });
        await flashbackRepo().update({ id: fb.id }, { songs: [] });
        return this.getFlashback(userId, fb.id);
    }

    /** The projects of the user by name, so the order stays put while they are edited (as for albums). */
    async list(userId: string): Promise<FlashbackSummary[]> {
        const all = await flashbackRepo().find({ where: { createdBy: userId }, order: { name: "ASC", id: "ASC" } });
        if (!all.length) return [];
        const rows: { flashbackId: number; count: string; first: number }[] = await photoRepo()
            .createQueryBuilder("p")
            .innerJoin(FlashbackPhotoEntity, "fp", "fp.photoId = p.id")
            .select("fp.flashbackId", "flashbackId")
            .addSelect("COUNT(*)", "count")
            .addSelect("MIN(fp.position)", "first")
            .where("fp.flashbackId IN (:...ids)", { ids: all.map((f) => f.id) })
            .groupBy("fp.flashbackId")
            .getRawMany();
        const counts = new Map(rows.map((r) => [Number(r.flashbackId), Number(r.count)]));
        const cardRows: { flashbackId: number; count: string }[] = await flashbackPhotoRepo()
            .createQueryBuilder("fp")
            .select("fp.flashbackId", "flashbackId")
            .addSelect("COUNT(*)", "count")
            .where("fp.flashbackId IN (:...ids) AND fp.card IS NOT NULL", { ids: all.map((f) => f.id) })
            .groupBy("fp.flashbackId")
            .getRawMany();
        const cardCounts = new Map(cardRows.map((r) => [Number(r.flashbackId), Number(r.count)]));
        // The cover is the photo at the first position of each project (a few projects, so one small lookup each).
        const coverIds = new Map<number, number>();
        for (const r of rows) {
            const link = await flashbackPhotoRepo().findOneBy({ flashbackId: Number(r.flashbackId), position: Number(r.first) });
            if (link?.photoId) coverIds.set(Number(r.flashbackId), link.photoId);
        }
        const coverPhotos = coverIds.size ? await photoRepo().find({ where: { id: In([...coverIds.values()]) } }) : [];
        const covers = new Map(coverPhotos.map((p) => [p.id, p]));
        // Only projects with a video need their photos for the fingerprint.
        const outOfDate = new Map<number, boolean>();
        for (const fb of all.filter((f) => f.vidClipId)) {
            outOfDate.set(fb.id, fb.renderedSettingsHash !== this.hashOf(fb, await this.liveItems(fb.id), "full"));
        }
        // With two ovals the length depends on the order of photos and cards, so those projects need their list.
        const screens = new Map<number, number>();
        for (const fb of all.filter((f) => hasTwoOvals(f.border))) screens.set(fb.id, screensOf(await this.liveItems(fb.id), fb.border).length);
        return all.map((fb) => {
            const photoCount = counts.get(fb.id) ?? 0;
            const cover = covers.get(coverIds.get(fb.id) ?? 0);
            const cardCount = cardCounts.get(fb.id) ?? 0;
            const screenCount = screens.get(fb.id) ?? photoCount + cardCount;
            const { lengthSec } = computeTiming({ photoCount: screenCount, songSecs: fb.songs.map((s) => s.durationSec), slotSec: fb.slotSec });
            return {
                id: fb.id,
                name: fb.name,
                photoCount,
                cardCount,
                lengthSec,
                vidClipId: fb.vidClipId,
                videoOutOfDate: outOfDate.get(fb.id) ?? null,
                updatedAt: fb.updatedAt.toISO()!,
                active: fb.active,
                cover: cover ? toTimelinePhoto(cover) : null,
            };
        });
    }

    /** Starts a new project and makes it active. When the active one is still empty it is the new one (nothing to start). */
    async create(userId: string, name?: string): Promise<FlashbackDetail> {
        const current = await this.findActive(userId);
        if (current && (await this.isUnused(current))) {
            if (name?.trim()) await flashbackRepo().update({ id: current.id }, { name: name.trim() });
            return this.getFlashback(userId, current.id);
        }
        if (current) await flashbackRepo().update({ id: current.id }, { active: false });
        return this.detail(await this.createEmpty(userId, name));
    }

    /**
     * Copies a project (photos in order, songs, seconds per photo, effects seed, resolution) into a new one and makes that active.
     * The video link and the preview are not copied: the copy has not been rendered.
     */
    async duplicate(userId: string, id: number): Promise<FlashbackDetail> {
        const source = await this.findOwn(userId, id);
        await this.retireActive(userId);
        const copy = await flashbackRepo().save(
            new FlashbackEntity({
                createdBy: userId,
                active: true,
                name: `${source.name ?? "Flashback"} (copy)`.slice(0, 200),
                slotSec: source.slotSec,
                seed: source.seed,
                songs: source.songs.map(({ source: from, id: songId, title, artist, durationSec, gainDb }) => ({
                    source: from,
                    id: songId,
                    title,
                    artist,
                    durationSec,
                    gainDb,
                })),
                outputHeight: source.outputHeight,
                style: source.style,
                border: source.border,
                backdrop: source.backdrop,
            })
        );
        const rows = await flashbackPhotoRepo().find({ where: { flashbackId: source.id }, order: { position: "ASC" } });
        if (rows.length)
            await flashbackPhotoRepo().insert(rows.map((r) => ({ flashbackId: copy.id, photoId: r.photoId, card: r.card, position: r.position, fit: r.fit, focusX: r.focusX, focusY: r.focusY, caption: r.caption })));
        return this.getFlashback(userId, copy.id);
    }

    /** Makes a project the active one. The one that was active stays as it is (deleted only when it was empty). */
    async open(userId: string, id: number): Promise<FlashbackDetail> {
        const target = await this.findOwn(userId, id);
        if (target.active) return this.detail(target);
        await this.retireActive(userId, target.id);
        await flashbackRepo().update({ id: target.id }, { active: true });
        return this.getFlashback(userId, target.id);
    }

    /** Deletes a project (the active one too: an empty one is made when the page needs it). The VID clip of a render is not touched. */
    async delete(userId: string, id: number): Promise<void> {
        const fb = await this.findOwn(userId, id);
        await flashbackRepo().delete({ id: fb.id });
        await removeOutputs(fb.id);
    }
}

export const flashbackService = new FlashbackService();
