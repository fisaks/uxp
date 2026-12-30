import { FlashbackBorder } from "@pic/common";

/** Pure: which items stand on the same screen when the frame has two ovals. */

/** The two ovals of one screen: item indexes (in list order); `null` = the oval stays black. */
export type Screen = [left: number, right: number | null];

/** What a lone photo does in the two-oval frame: only the left oval, or both ovals show it. */
export type LonePhoto = "left" | "both";

/**
 * Items shown two at a time, in list order: photos with photos, cards with cards. A run of the same kind is paired from its start; a card
 * left over is shown in both ovals, a photo left over as `lonePhoto` says. A card never moves past a photo, so the order stays.
 */
export const pairScreens = (items: { card?: unknown }[], lonePhoto: LonePhoto): Screen[] => {
    const screens: Screen[] = [];
    let i = 0;
    while (i < items.length) {
        const card = !!items[i].card;
        let end = i;
        while (end < items.length && !!items[end].card === card) end++;
        for (; i + 1 < end; i += 2) screens.push([i, i + 1]);
        if (i < end) {
            screens.push([i, card || lonePhoto === "both" ? i : null]);
            i++;
        }
    }
    return screens;
};

export const hasTwoOvals = (border: FlashbackBorder | null | undefined): boolean => border?.shape === "oval2";

/** The screens of a project: two items each with two ovals, else one item each. */
export const screensOf = (items: { card?: unknown }[], border: FlashbackBorder | null | undefined, lonePhoto: LonePhoto): Screen[] =>
    hasTwoOvals(border) ? pairScreens(items, lonePhoto) : items.map((_, i): Screen => [i, null]);

/** Until the P2 test decides, a lone photo shows in both ovals. */
export const LONE_PHOTO_DEFAULT: LonePhoto = "both";
