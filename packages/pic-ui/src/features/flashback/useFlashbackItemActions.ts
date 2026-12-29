import { FlashbackDetail, FlashbackItem, FlashbackPhotoFraming } from "@pic/common";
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

const NONE: FlashbackItem[] = [];
const NO_FRAMING_LIST: FlashbackPhotoFraming[] = [];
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
    const [setFraming] = useSetFlashbackFramingMutation();
    const items = detail?.items ?? NONE;
    const framing = detail?.framing ?? NO_FRAMING_LIST;
    const photos = detail?.photos ?? NO_PHOTOS;

    /** Puts items taken out back where they were: the photos and cards are added again (at the end), then everything is put in the old order. */
    const restore = useCallback(
        async (before: FlashbackItem[], gone: FlashbackItem[], framed: FlashbackPhotoFraming[]) => {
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
        },
        [addPhotos, addCards, dispatch, orderItems, setFraming]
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
            if (photoIds.length) await removePhotos(photoIds).unwrap();
            if (cardIds.length) await removeCards(cardIds).unwrap();
            showUndo(message, () => restore(before, gone, framed));
        },
        [items, framing, removePhotos, removeCards, restore, showUndo]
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

    return { takeOut, move, removeAllCards, sortByDate, addChapterCards, cardCount };
};
