import { FlashbackCard } from "@pic/common";
import path from "path";
import sharp, { OverlayOptions } from "sharp";

/** The fonts of the styles: OFL, with their licences, in `assets/fonts` of the package (it is copied by the deploy; `src` and `dist` are one level down). */
const FONT_DIR = path.join(__dirname, "..", "..", "assets", "fonts");

export type FontKey =
    | "playfair"
    | "cormorant"
    | "dmserif"
    | "montserrat"
    | "raleway"
    | "josefin"
    | "dancing"
    | "greatvibes"
    | "caveat"
    | "parisienne"
    | "courier"
    | "abril";

/** `weight` is a name from the variable font (empty for a font with one weight). `script` fonts are drawn larger and get a plain font for the subline. */
const FONTS: Record<FontKey, { file: string; family: string; weight: string; script?: boolean }> = {
    playfair: { file: "PlayfairDisplay-VF.ttf", family: "Playfair Display", weight: "SemiBold" },
    cormorant: { file: "CormorantGaramond-VF.ttf", family: "Cormorant Garamond", weight: "SemiBold" },
    dmserif: { file: "DMSerifDisplay-Regular.ttf", family: "DM Serif Display", weight: "" },
    montserrat: { file: "Montserrat-VF.ttf", family: "Montserrat", weight: "SemiBold" },
    raleway: { file: "Raleway-VF.ttf", family: "Raleway", weight: "Medium" },
    josefin: { file: "JosefinSans-VF.ttf", family: "Josefin Sans", weight: "SemiBold" },
    dancing: { file: "DancingScript-VF.ttf", family: "Dancing Script", weight: "Bold", script: true },
    greatvibes: { file: "GreatVibes-Regular.ttf", family: "Great Vibes", weight: "", script: true },
    caveat: { file: "Caveat-VF.ttf", family: "Caveat", weight: "SemiBold", script: true },
    parisienne: { file: "Parisienne-Regular.ttf", family: "Parisienne", weight: "", script: true },
    courier: { file: "CourierPrime-Regular.ttf", family: "Courier Prime", weight: "" },
    abril: { file: "AbrilFatface-Regular.ttf", family: "Abril Fatface", weight: "" },
};

export type TextLook = {
    titleFont: FontKey;
    /** Default: the title font, or Raleway when that is a script font. */
    subFont?: FontKey;
    colour: string;
    /** `shadow`: a soft dark (light on dark text: dark) shadow; `none`: the text alone. */
    readability: "none" | "shadow";
};

/** Title height as a fraction of the frame height, and the subline's (the "M" size of the T0 spike; one size for cards). */
const TITLE_SIZE = 0.1;
const SUBLINE_SIZE = 0.042;
const SCRIPT_FACTOR = 1.25;
/** Gap between title and subline, as a fraction of the title size. */
const GAP = 0.22;
/** The text is at most this wide, as a fraction of the frame width. */
const MAX_WIDTH = 0.84;

const escapeMarkup = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * One text (wrapped, centred) as RGBA. A space at each end keeps swashes of script fonts inside pango's box (they are cut off at the box otherwise);
 * for centred text the two spaces cancel out.
 */
const textImage = async (text: string, font: FontKey, px: number, colour: string, maxWidth: number) => {
    const f = FONTS[font];
    const { data, info } = await sharp({
        text: {
            text: `<span foreground="${colour}"> ${escapeMarkup(text)} </span>`,
            font: `${f.family}${f.weight ? ` ${f.weight}` : ""} ${Math.round(px)}`,
            fontfile: path.join(FONT_DIR, f.file),
            rgba: true,
            dpi: 72,
            width: Math.round(maxWidth),
            wrap: "word",
            align: "centre",
        },
    })
        .png()
        .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
};

type Line = { text: string; font: FontKey; px: number };

/** The text of a card as a transparent block, cropped to the text (and room for the shadow), and where its top-left corner goes to centre it in a W x H frame. */
export const drawCardText = async (W: number, H: number, card: FlashbackCard, look: TextLook): Promise<{ input: Buffer; left: number; top: number }> => {
    const title = FONTS[look.titleFont];
    const titlePx = H * TITLE_SIZE * (title.script ? SCRIPT_FACTOR : 1);
    const subFont = look.subFont ?? (title.script ? "raleway" : look.titleFont);
    const lines: Line[] = [{ text: card.title, font: look.titleFont, px: titlePx }];
    if (card.subline) lines.push({ text: card.subline, font: subFont, px: H * SUBLINE_SIZE });

    const shadowColour = look.colour.toLowerCase() === "#ffffff" ? "#000000" : "#ffffff";
    const maxWidth = W * MAX_WIDTH;
    const front = await Promise.all(lines.map((l) => textImage(l.text, l.font, l.px, look.colour, maxWidth)));
    const back = look.readability === "shadow" ? await Promise.all(lines.map((l) => textImage(l.text, l.font, l.px, shadowColour, maxWidth))) : [];

    const gap = Math.round(titlePx * GAP);
    const blockW = Math.max(...front.map((i) => i.width));
    const blockH = front.reduce((sum, i) => sum + i.height, 0) + gap * (front.length - 1);
    const pad = Math.round(titlePx * 0.5);
    const canvasW = blockW + pad * 2;
    const canvasH = blockH + pad * 2;
    const stack = (images: typeof front, dx = 0, dy = 0) => {
        let y = 0;
        return images.map((i) => {
            const placed = { input: i.data, left: Math.round((blockW - i.width) / 2) + pad + dx, top: y + pad + dy };
            y += i.height + gap;
            return placed;
        });
    };
    const transparent = { width: canvasW, height: canvasH, channels: 4 as const, background: { r: 0, g: 0, b: 0, alpha: 0 } };

    const layers: OverlayOptions[] = [];
    if (back.length) {
        const offset = Math.max(2, Math.round(titlePx * 0.04));
        const shadow = await sharp({ create: transparent })
            .composite(stack(back, offset, offset))
            .png()
            .toBuffer();
        const blurred = await sharp(shadow).blur(Math.max(1, titlePx * 0.05)).png().toBuffer();
        // Twice: one pass of a soft shadow is too faint on a light photo.
        layers.push({ input: blurred, left: 0, top: 0 }, { input: blurred, left: 0, top: 0 });
    }
    layers.push(...stack(front));
    const input = await sharp({ create: transparent }).composite(layers).png().toBuffer();
    return { input, left: Math.max(0, Math.round((W - canvasW) / 2)), top: Math.max(0, Math.round((H - canvasH) / 2)) };
};
