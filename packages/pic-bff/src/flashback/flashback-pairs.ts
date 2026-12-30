import { FlashbackBorder } from "@pic/common";

/** Pure: which items stand on the same screen when the frame has two ovals. */

/** The two ovals of one screen: item indexes (in list order); `null` = the oval stays black. */
export type Screen = [left: number, right: number | null];

/**
 * Items shown two at a time, in list order: photos with photos, cards with cards. A run of the same kind is paired from its start; a card
 * left over, and a photo left over, is shown in both ovals (decided with test clips, 2026-12-30). A card never moves past a photo, so the order stays.
 */
export const pairScreens = (items: { card?: unknown }[]): Screen[] => {
    const screens: Screen[] = [];
    let i = 0;
    while (i < items.length) {
        const card = !!items[i].card;
        let end = i;
        while (end < items.length && !!items[end].card === card) end++;
        for (; i + 1 < end; i += 2) screens.push([i, i + 1]);
        if (i < end) {
            screens.push([i, i]);
            i++;
        }
    }
    return screens;
};

export const hasTwoOvals = (border: FlashbackBorder | null | undefined): boolean => border?.shape === "oval2";

/** The screens of a project: two items each with two ovals, else one item each. */
export const screensOf = (items: { card?: unknown }[], border: FlashbackBorder | null | undefined): Screen[] =>
    hasTwoOvals(border) ? pairScreens(items) : items.map((_, i): Screen => [i, null]);
