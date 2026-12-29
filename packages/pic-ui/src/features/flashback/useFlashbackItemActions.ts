import { FlashbackCard, FlashbackDetail, FlashbackItem, FlashbackPhotoCaption, FlashbackPhotoFraming } from "@pic/common";
import { getUxpLocale, getUxpWindow } from "@uxp/ui-lib";
import { useCallback } from "react";
import { useUndo } from "../../common/UndoProvider";
import { useAppDispatch } from "../../hooks";
import {
    flashbackApi,
    useAddFlashbackCardsMutation,
    useAddFlashbackChapterCardsMutation,
    useAddFlashbackPhotosMutation,
    useOrderFlashbackItemsMutation,
    useRemoveFlashbackCardsMutation,
    useRemoveFlashbackPhotosMutation,
    useSuggestFlashbackCardMutation,
    useUpdateFlashbackCardMutation,
    useSetFlashbackCaptionMutation,
    useSetFlashbackFramingMutation,
} from "./flashback.api";

/** Oldest first. A card takes the date of the photo after it, so it stays in front of its chapter; a card at the end stays at the end. */
export const itemsByDate = (items: FlashbackItem[], takenAt: Map<number, number>): number[] => {
    const keys = new Map<number, number>();
    let next = Infinity;
    for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (item.kind === "photo") next = takenAt.get(item.photoId) ?? 0;
        keys.set(item.id, next);
    }
    return items
        .map((item, index) => ({ item, index, key: keys.get(item.id) ?? 0 }))
        .sort((a, b) => a.key - b.key || Number(b.item.kind === "card") - Number(a.item.kind === "card") || a.index - b.index)
        .map((x) => x.item.id);
};

/** True when the photos are already oldest first (cards do not count). */
export const photosInDateOrder = (detail: FlashbackDetail): boolean =>
    detail.photos.every((p, i) => i === 0 || Date.parse(detail.photos[i - 1].takenAt) <= Date.parse(p.takenAt));

/** The photos (item ids) from `from` on, up to the next card: what a card put in front of `from` introduces. */
const photosUntilCard = (items: FlashbackItem[], from: number): number[] => {
    const ids: number[] = [];
    for (let i = from; i < items.length && items[i].kind === "photo"; i++) ids.push(items[i].id);
    return ids;
};

/** The photos just before `to`, back to the previous card. */
const photosBefore = (items: FlashbackItem[], to: number): number[] => {
    const ids: number[] = [];
    for (let i = to - 1; i >= 0 && items[i].kind === "photo"; i--) ids.unshift(items[i].id);
    return ids;
};

/** True when the selected items are all photos and sit next to each other (a chapter is a stretch of photos). */
export const isChapterSelection = (items: FlashbackItem[], selected: ReadonlySet<number>): boolean => {
    const at = items.flatMap((item, i) => (selected.has(item.id) ? [i] : []));
    return at.length > 0 && at[at.length - 1] - at[0] === at.length - 1 && at.every((i) => items[i].kind === "photo");
};

const FALLBACK_TITLE = "Title";

const NONE: FlashbackItem[] = [];
const NO_FRAMING_LIST: FlashbackPhotoFraming[] = [];
const NO_CAPTIONS: FlashbackPhotoCaption[] = [];
const NO_PHOTOS: FlashbackDetail["photos"] = [];

/**
 * What can be done with the items of the workbench (photos and cards), each with its Undo. Items are told apart by the id of the item, which stays
 * when it moves; a photo that is taken out and put back gets a new one, so Undo works out the new ids from the answer.
 */
export const useFlashbackItemActions = (detail: FlashbackDetail | undefined) => {
    const dispatch = useAppDispatch();
    const showUndo = useUndo();
    const [orderItems] = useOrderFlashbackItemsMutation();
    const [addPhotos] = useAddFlashbackPhotosMutation();
    const [removePhotos] = useRemoveFlashbackPhotosMutation();
    const [addCards] = useAddFlashbackCardsMutation();
    const [removeCards] = useRemoveFlashbackCardsMutation();
    const [addChapters] = useAddFlashbackChapterCardsMutation();
    const [suggest] = useSuggestFlashbackCardMutation();
    const [updateCard] = useUpdateFlashbackCardMutation();
    const [setFraming] = useSetFlashbackFramingMutation();
    const [setCaption] = useSetFlashbackCaptionMutation();
    const items = detail?.items ?? NONE;
    const framing = detail?.framing ?? NO_FRAMING_LIST;
    const captions = detail?.captions ?? NO_CAPTIONS;
    const photos = detail?.photos ?? NO_PHOTOS;

    /** Puts items taken out back where they were: the photos and cards are added again (at the end), then everything is put in the old order. */
    const restore = useCallback(
        async (before: FlashbackItem[], gone: FlashbackItem[], framed: FlashbackPhotoFraming[], captioned: FlashbackPhotoCaption[]) => {
            const goneIds = new Set(gone.map((i) => i.id));
            const photoIds = gone.flatMap((i) => (i.kind === "photo" ? [i.photoId] : []));
            const cards = gone.flatMap((i) => (i.kind === "card" ? [i] : []));
            if (photoIds.length) await addPhotos({ photoIds }).unwrap();
            const made = cards.length ? (await addCards({ cards: cards.map((c) => ({ card: c.card, beforeItemId: null })) }).unwrap()).itemIds : [];
            const request = dispatch(flashbackApi.endpoints.getWorkbench.initiate(undefined, { forceRefetch: true }));
            const fresh = await request.unwrap().finally(() => request.unsubscribe());
            const newOfPhoto = new Map(fresh.items.flatMap((i) => (i.kind === "photo" ? [[i.photoId, i.id] as const] : [])));
            const newOfCard = new Map(cards.map((c, i) => [c.id, made[i]] as const));
            const ids = before.flatMap((i) => {
                if (!goneIds.has(i.id)) return [i.id];
                const id = i.kind === "photo" ? newOfPhoto.get(i.photoId) : newOfCard.get(i.id);
                return id === undefined ? [] : [id];
            });
            const known = new Set(ids);
            await orderItems([...ids, ...fresh.items.map((i) => i.id).filter((id) => !known.has(id))]).unwrap();
            for (const f of framed) await setFraming({ photoId: f.photoId, fit: f.fit, focusX: f.focusX, focusY: f.focusY }).unwrap();
            for (const c of captioned) await setCaption(c).unwrap();
        },
        [addPhotos, addCards, dispatch, orderItems, setFraming, setCaption]
    );

    /** Takes photos and cards out of the Flashback (a card is deleted, a photo only leaves the list). */
    const takeOut = useCallback(
        async (itemIds: number[], message: string) => {
            const before = items;
            const gone = before.filter((i) => itemIds.includes(i.id));
            if (!gone.length) return;
            const photoIds = gone.flatMap((i) => (i.kind === "photo" ? [i.photoId] : []));
            const cardIds = gone.filter((i) => i.kind === "card").map((i) => i.id);
            const framed = framing.filter((f) => photoIds.includes(f.photoId));
            const captioned = captions.filter((c) => photoIds.includes(c.photoId));
            if (photoIds.length) await removePhotos(photoIds).unwrap();
            if (cardIds.length) await removeCards(cardIds).unwrap();
            showUndo(message, () => restore(before, gone, framed, captioned));
        },
        [items, framing, captions, removePhotos, removeCards, restore, showUndo]
    );

    /** A new order of the items; Undo puts the old one back. */
    const move = useCallback(
        async (ids: number[], message: string) => {
            const before = items.map((i) => i.id);
            await orderItems(ids).unwrap();
            showUndo(message, async () => void (await orderItems(before).unwrap()));
        },
        [items, orderItems, showUndo]
    );

    const cardCount = items.filter((i) => i.kind === "card").length;

    /** Takes out every card; Undo puts them back in front of the item they were in front of. */
    const removeAllCards = useCallback(async () => {
        const cards = items.filter((i) => i.kind === "card");
        if (!cards.length) return;
        await removeCards(cards.map((c) => c.id)).unwrap();
        showUndo(cards.length === 1 ? "Card removed" : `${cards.length} cards removed`, async () => {
            const gone = new Set(cards.map((c) => c.id));
            const request = cards.map((c) => {
                const at = items.findIndex((i) => i.id === c.id);
                const after = items.slice(at + 1).find((i) => !gone.has(i.id));
                return { card: c.kind === "card" ? c.card : { title: "" }, beforeItemId: after?.id ?? null };
            });
            await addCards({ cards: request }).unwrap();
        });
    }, [items, removeCards, addCards, showUndo]);

    /** Oldest first; Undo puts the old order back. */
    const sortByDate = useCallback(async () => {
        const takenAt = new Map(photos.map((p) => [p.id, Date.parse(p.takenAt)] as const));
        await move(itemsByDate(items, takenAt), "Sorted by date taken");
    }, [photos, items, move]);

    /** The chapter cards (and opening and end card) in the language of the user; Undo takes out the ones that were made. */
    const addChapterCards = useCallback(async () => {
        const name = getUxpWindow()?.getUser()?.firstName ?? "";
        const { itemIds } = await addChapters({ locale: getUxpLocale(), name, opening: true, end: true }).unwrap();
        if (!itemIds.length) return 0;
        showUndo(itemIds.length === 1 ? "1 card added" : `${itemIds.length} cards added`, async () => void (await removeCards(itemIds).unwrap()));
        return itemIds.length;
    }, [addChapters, removeCards, showUndo]);

    /** The text for a card for some photos (item ids): their shared album or their date, in the language of the user. */
    const suggestText = useCallback(
        async (photoItemIds: number[]): Promise<FlashbackCard> =>
            photoItemIds.length ? await suggest({ itemIds: photoItemIds, locale: getUxpLocale() }).unwrap() : { title: FALLBACK_TITLE },
        [suggest]
    );

    /** A card in front of an item ("+" between tiles), with the suggested text for the photos after it (else the ones before it). Returns the id of the card. */
    const addCardBefore = useCallback(
        async (itemId: number): Promise<number> => {
            const at = items.findIndex((i) => i.id === itemId);
            if (at < 0) return -1;
            const forPhotos = photosUntilCard(items, at);
            const card = await suggestText(forPhotos.length ? forPhotos : photosBefore(items, at));
            const { itemIds } = await addCards({ cards: [{ card, beforeItemId: itemId }] }).unwrap();
            showUndo("Card added", async () => void (await removeCards(itemIds).unwrap()));
            return itemIds[0];
        },
        [items, suggestText, addCards, removeCards, showUndo]
    );

    /** A card after an item (the "add card" button on a card), with the suggested text for the photos that follow it. Returns the id of the card. */
    const addCardAfter = useCallback(
        async (itemId: number): Promise<number> => {
            const at = items.findIndex((i) => i.id === itemId);
            if (at < 0) return -1;
            // At the very end the card is an end card: the text the install has set for it.
            const atEnd = at === items.length - 1;
            const card = atEnd
                ? await suggest({ itemIds: [], locale: getUxpLocale(), end: true, name: getUxpWindow()?.getUser()?.firstName ?? "" }).unwrap()
                : await suggestText(photosUntilCard(items, at + 1));
            const { itemIds } = await addCards({ cards: [{ card, beforeItemId: items[at + 1]?.id ?? null }] }).unwrap();
            showUndo("Card added", async () => void (await removeCards(itemIds).unwrap()));
            return itemIds[0];
        },
        [items, suggest, suggestText, addCards, removeCards, showUndo]
    );

    /**
     * "Make chapter" for photos that sit together: a card in front of the first one (text from the selected photos) and, when the selection is more
     * than one photo and other photos follow, a card after the last one that starts the next chapter (text from the photos after it).
     * One Undo takes out both. Returns the id of the first card.
     */
    const makeChapter = useCallback(
        async (selected: ReadonlySet<number>): Promise<number> => {
            if (!isChapterSelection(items, selected)) return -1;
            const first = items.findIndex((i) => selected.has(i.id));
            const last = first + selected.size - 1;
            const cards = [{ card: await suggestText([...selected]), beforeItemId: items[first].id as number | null }];
            const next = items[last + 1];
            if (selected.size > 1 && next && next.kind === "photo") {
                cards.push({ card: await suggestText(photosUntilCard(items, last + 1)), beforeItemId: next.id });
            }
            const { itemIds } = await addCards({ cards }).unwrap();
            showUndo(itemIds.length === 1 ? "Chapter card added" : "Chapter cards added", async () => void (await removeCards(itemIds).unwrap()));
            return itemIds[0];
        },
        [items, suggestText, addCards, removeCards, showUndo]
    );

    /** Saves the text of a card; Undo puts the old text back. */
    const editCard = useCallback(
        async (itemId: number, card: FlashbackCard) => {
            const old = items.find((i) => i.id === itemId);
            await updateCard({ itemId, card }).unwrap();
            if (old?.kind === "card") showUndo("Card text changed", async () => void (await updateCard({ itemId, card: old.card }).unwrap()));
        },
        [items, updateCard, showUndo]
    );

    return { takeOut, move, removeAllCards, sortByDate, addChapterCards, addCardBefore, addCardAfter, makeChapter, editCard, cardCount };
};
