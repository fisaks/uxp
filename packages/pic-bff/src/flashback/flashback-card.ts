import { FlashbackCard, FlashbackStyleId } from "@pic/common";
import { createHash } from "crypto";
import path from "path";
import sharp from "sharp";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { render } from "../library/derived-images";
import { picConfig } from "../pic.config";
import { CardBackground, DEFAULT_STYLE, STYLE_LOOKS } from "./flashback-styles";
import { drawCardText } from "./flashback-text";

/** A card is drawn 16:9, as wide as asked. */
const ASPECT = 16 / 9;

/** The SVG backgrounds are drawn on this size and scaled, so the grain and the gradients look the same at every size. */
const DESIGN_W = 1920;
const DESIGN_H = 1080;

const noise = (frequency: string | number, octaves: number, opacity: number, seed: number) =>
    `<filter id="n${seed}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${frequency}" numOctaves="${octaves}" seed="${seed}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="${DESIGN_W}" height="${DESIGN_H}" filter="url(#n${seed})" opacity="${opacity}"/>`;

const vignette = (colour: string, from: number, strength: number) =>
    `<defs><radialGradient id="v" r="75%"><stop offset="${from}%" stop-color="${colour}" stop-opacity="0"/><stop offset="100%" stop-color="${colour}" stop-opacity="${strength}"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#v)"/>`;

const fill = (colour: string) => `<rect width="100%" height="100%" fill="${colour}"/>`;

/** The SVG body of a background that needs no photo; null for the ones that do. */
const svgBody = (bg: CardBackground): string | null => {
    switch (bg.kind) {
        case "black":
            return fill("#000");
        case "solid":
            return fill(bg.colour);
        case "linear":
            return `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg.from}"/><stop offset="1" stop-color="${bg.to}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`;
        case "radial":
            return `<defs><radialGradient id="g" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="${bg.from}"/><stop offset="1" stop-color="${bg.to}"/></radialGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`;
        case "paper":
            return `${fill("#e8dfcb")}${noise(0.012, 3, 0.18, 2)}${noise(0.9, 2, 0.14, 5)}${vignette("#4a3520", 55, 0.45)}`;
        case "linen":
            return `${fill("#cdc5b6")}${noise("0.6 0.015", 2, 0.22, 7)}${noise("0.015 0.6", 2, 0.22, 9)}${vignette("#000", 60, 0.35)}`;
        case "grain":
            return `${fill(bg.base)}${noise(1.4, 1, 0.16, 11)}${vignette("#000", 50, 0.7)}`;
        default:
            return null;
    }
};

const svgImage = (body: string, w: number, h: number): Promise<Buffer> =>
    sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${DESIGN_W} ${DESIGN_H}" preserveAspectRatio="none">${body}</svg>`))
        .flatten({ background: "#000" })
        .jpeg({ quality: 92 })
        .toBuffer();

/** A photo of the Flashback, upright and adjusted as it is shown, cut to the card and made dark; `dimmed` also darkens the edges. */
const photoBackground = async (kind: "blurred" | "dimmed", photo: PhotoEntity, w: number, h: number): Promise<Buffer> => {
    const original = path.join(picConfig.mediaRoot ?? "", photo.relPath);
    const base = (await render(original, photo, Math.max(w, h))).removeAlpha().resize(w, h, { fit: "cover" });
    if (kind === "blurred") return base.blur(Math.max(1, w / 64)).modulate({ brightness: 0.5 }).jpeg({ quality: 92 }).toBuffer();
    const dim = await base.modulate({ brightness: 0.55 }).png().toBuffer();
    const edges = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${vignette("#000", 55, 0.75)}</svg>`)).png().toBuffer();
    return sharp(dim)
        .composite([{ input: edges }])
        .jpeg({ quality: 92 })
        .toBuffer();
};

/** The photo a card takes its background from: the first photo after it, else the last one before it. */
export const cardBackgroundPhoto = <T extends { card: unknown; photo: PhotoEntity | null }>(items: T[], index: number): PhotoEntity | null =>
    items.slice(index + 1).find((i) => i.photo)?.photo ?? items.slice(0, index).reverse().find((i) => i.photo)?.photo ?? null;

/** What a card looks like is made from: the same value gives the same picture. Used in the URL of the picture and as its file name. */
export const cardVersion = (card: FlashbackCard, style: FlashbackStyleId | null, background: PhotoEntity | null): string => {
    const look = STYLE_LOOKS[style ?? DEFAULT_STYLE];
    // The photo only counts when the style uses one. `sha256` is the file; the turn, red eye and Adjust are part of how it looks.
    const photo =
        background && (look.background.kind === "blurred" || look.background.kind === "dimmed")
            ? [background.id, background.sha256, background.rotation, background.redEye ?? null, background.adjust ?? null]
            : null;
    return createHash("sha256")
        .update(JSON.stringify([card.title, card.subline ?? null, style ?? DEFAULT_STYLE, photo]))
        .digest("hex")
        .slice(0, 32);
};

/** A card as a JPEG `width` wide (16:9, or another `aspect` = width / height): the background of the style with the text of the card centred on it. */
export const drawCard = async (card: FlashbackCard, style: FlashbackStyleId | null, width: number, background: PhotoEntity | null, aspect = ASPECT): Promise<Buffer> => {
    const look = STYLE_LOOKS[style ?? DEFAULT_STYLE];
    const w = Math.round(width / 2) * 2;
    const h = Math.round(w / aspect / 2) * 2;
    const bg = look.background;
    const body = svgBody(bg);
    const base =
        body !== null
            ? await svgImage(body, w, h)
            : background
              ? await photoBackground(bg.kind as "blurred" | "dimmed", background, w, h)
              : await svgImage(fill("#000"), w, h);
    const text = await drawCardText(w, h, card, look.text);
    return sharp(base).composite([text]).jpeg({ quality: 90 }).toBuffer();
};
