import { FlashbackStyleId } from "@pic/common";
import { TextLook } from "./flashback-text";

/** What is behind the text of a card. `blurred` and `dimmed` use a photo of the Flashback (the one after the card); without one they are black. */
export type CardBackground =
    | { kind: "black" }
    | { kind: "solid"; colour: string }
    | { kind: "linear"; from: string; to: string }
    | { kind: "radial"; from: string; to: string }
    | { kind: "paper" }
    | { kind: "linen" }
    | { kind: "grain"; base: string }
    | { kind: "blurred" }
    | { kind: "dimmed" };

export type StyleLook = { text: TextLook; background: CardBackground };

/** The default look of the cards. */
export const DEFAULT_STYLE: FlashbackStyleId = "classic";

/** The 12 styles of `FLASHBACK_STYLES`: fonts, background and colours of the cards, all drawn by the server (no licensed images). */
export const STYLE_LOOKS: Record<FlashbackStyleId, StyleLook> = {
    classic: { text: { titleFont: "playfair", colour: "#ffffff", readability: "none" }, background: { kind: "black" } },
    elegant: { text: { titleFont: "cormorant", colour: "#ffffff", readability: "none" }, background: { kind: "radial", from: "#6b2a2a", to: "#0d0505" } },
    modern: { text: { titleFont: "montserrat", colour: "#ffffff", readability: "shadow" }, background: { kind: "blurred" } },
    clean: { text: { titleFont: "raleway", colour: "#ffffff", readability: "none" }, background: { kind: "linear", from: "#2c3e50", to: "#000000" } },
    bold: { text: { titleFont: "abril", colour: "#ffffff", readability: "shadow" }, background: { kind: "dimmed" } },
    editorial: { text: { titleFont: "dmserif", colour: "#ffffff", readability: "none" }, background: { kind: "solid", colour: "#1d2b4a" } },
    nordic: { text: { titleFont: "josefin", colour: "#2e2a24", readability: "none" }, background: { kind: "linen" } },
    film: { text: { titleFont: "courier", colour: "#ffffff", readability: "none" }, background: { kind: "grain", base: "#1d1d1f" } },
    romantic: { text: { titleFont: "greatvibes", colour: "#3b2a1c", readability: "none" }, background: { kind: "paper" } },
    handwritten: { text: { titleFont: "dancing", colour: "#f3ead8", readability: "none" }, background: { kind: "grain", base: "#2a2218" } },
    playful: { text: { titleFont: "caveat", colour: "#ffffff", readability: "none" }, background: { kind: "solid", colour: "#2f5d62" } },
    script: { text: { titleFont: "parisienne", colour: "#ffffff", readability: "none" }, background: { kind: "black" } },
};

/** A card on a photo background moves slowly like a photo; on any other background it stands still. */
export const cardZooms = (style: FlashbackStyleId | null): boolean => {
    const kind = STYLE_LOOKS[style ?? DEFAULT_STYLE].background.kind;
    return kind === "blurred" || kind === "dimmed";
};
