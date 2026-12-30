import { FLASHBACK_CAPTION_POSITIONS, FlashbackCaptionPosition, FlashbackCard } from "@pic/common";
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
const textImage = (text: string, font: FontKey, px: number, colour: string, maxWidth: number, align: "left" | "centre" | "right" = "centre") => {
    // One at a time: pango/fontconfig (font files are registered on every render) can hang when texts are drawn in parallel, and when it does it holds
    // all four libuv threads, so every request that needs the thread pool hangs with it (seen on prod 2026-12-29, typing in the card editor).
    const run = textQueue.then(() => drawText(text, font, px, colour, maxWidth, align));
    textQueue = run.then(
        () => undefined,
        () => undefined
    );
    return run;
};

let textQueue: Promise<void> = Promise.resolve();

const drawText = async (text: string, font: FontKey, px: number, colour: string, maxWidth: number, align: "left" | "centre" | "right") => {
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
            align,
        },
    })
        .png()
        .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
};

type Line = { text: string; font: FontKey; px: number };

/** The text of a card as a transparent block, cropped to the text (and room for the shadow), and where its top-left corner goes to centre it in a W x H frame. */
export const drawCardText = async (W: number, H: number, card: FlashbackCard, look: TextLook): Promise<{ input: Buffer; left: number; top: number }> => {
    // A long text is drawn smaller until the block fits in the frame (the composite fails when the block is bigger than the frame).
    let scale = 1;
    for (let attempt = 0; ; attempt++) {
        const block = await drawCardBlock(W, H, card, look, scale);
        if ((block.canvasW <= W && block.canvasH <= H) || attempt >= MAX_FIT_ATTEMPTS) return block;
        scale *= Math.min(FIT_STEP, (W / block.canvasW) * 0.98, (H / block.canvasH) * 0.98);
    }
};

/** How much smaller the text is drawn each time it does not fit, and how many times that is tried. */
const FIT_STEP = 0.85;
const MAX_FIT_ATTEMPTS = 12;

const drawCardBlock = async (W: number, H: number, card: FlashbackCard, look: TextLook, scale: number) => {
    const title = FONTS[look.titleFont];
    const titlePx = H * TITLE_SIZE * (title.script ? SCRIPT_FACTOR : 1) * scale;
    const subFont = look.subFont ?? (title.script ? "raleway" : look.titleFont);
    const lines: Line[] = [{ text: card.title, font: look.titleFont, px: titlePx }];
    if (card.subline) lines.push({ text: card.subline, font: subFont, px: H * SUBLINE_SIZE * scale });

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
    return { input, left: Math.max(0, Math.round((W - canvasW) / 2)), top: Math.max(0, Math.round((H - canvasH) / 2)), canvasW, canvasH };
};

/** Caption size as a fraction of the frame height (the "M" size of the T0 spike), the width the text may take and the room round it. */
const CAPTION_SIZE = 0.055;
const CAPTION_MAX_WIDTH = 0.8;
/** The room between the text and the frame's edge, as a fraction of the frame's height (the sides get the same distance in pixels). */
export const CAPTION_MARGIN = 0.07;

const placeOf = (position: FlashbackCaptionPosition) => FLASHBACK_CAPTION_POSITIONS.find((p) => p.id === position)!;

/** The ffmpeg `overlay` x and y of a caption block in the frame (W, H = the frame, w, h = the block). One table for the render; `captionCorner` gives the same for the preview. */
export const captionOverlayPlace = (position: FlashbackCaptionPosition): { x: string; y: string } => {
    const { h, v } = placeOf(position);
    return {
        x: h === "left" ? `H*${CAPTION_MARGIN}` : h === "right" ? `W-w-H*${CAPTION_MARGIN}` : "(W-w)/2",
        y: v === "top" ? `H*${CAPTION_MARGIN}` : v === "bottom" ? `H-h-H*${CAPTION_MARGIN}` : "(H-h)/2",
    };
};

/** Where the block (w x h) goes in a W x H frame, in pixels: the same place as `captionOverlayPlace`. */
export const captionCorner = (position: FlashbackCaptionPosition, W: number, H: number, w: number, h: number, m = H * CAPTION_MARGIN): { left: number; top: number } => {
    const { h: horizontal, v: vertical } = placeOf(position);
    return {
        left: Math.max(0, Math.round(horizontal === "left" ? m : horizontal === "right" ? W - w - m : (W - w) / 2)),
        top: Math.max(0, Math.round(vertical === "top" ? m : vertical === "bottom" ? H - h - m : (H - h) / 2)),
    };
};

/** True for a colour that looks light (then the outline is dark, else light). */
const isLight = (hex: string): boolean => {
    const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    return 0.299 * r + 0.587 * g + 0.114 * b > 140;
};

/**
 * The text over a photo as a transparent block cropped to the text and its outline (an outline reads on white and dark photos alike). The font and
 * the colour are the style's. `H` is the frame height the video is made at; the block is placed by the render plan (see `captionOverlayPlace`).
 * Lines are aligned to the side the text sits on (left, centre, right).
 */
export const drawCaptionText = async (W: number, H: number, text: string, look: TextLook, position: FlashbackCaptionPosition, boxW = W, scale = 1): Promise<{ input: Buffer; width: number; height: number }> => {
    const font = FONTS[look.titleFont];
    const px = H * CAPTION_SIZE * (font.script ? SCRIPT_FACTOR : 1) * scale;
    const maxWidth = boxW * CAPTION_MAX_WIDTH;
    const align = placeOf(position).h === "left" ? "left" : placeOf(position).h === "right" ? "right" : "centre";
    const front = await textImage(text, look.titleFont, px, look.colour, maxWidth, align);
    const outlineColour = isLight(look.colour) ? "#000000" : "#ffffff";
    const back = await textImage(text, look.titleFont, px, outlineColour, maxWidth, align);

    const pad = Math.ceil(px * 0.3);
    const width = front.width + pad * 2;
    const height = front.height + pad * 2;
    const radius = Math.max(2, Math.round(px * 0.06));
    // The outline: the outline-coloured text moved round a circle, twice (two radii), then the text on top.
    const offsets: [number, number][] = [];
    for (const r of [radius, radius / 2]) for (let a = 0; a < 16; a++) offsets.push([Math.round(Math.cos((a * Math.PI) / 8) * r), Math.round(Math.sin((a * Math.PI) / 8) * r)]);
    const layers: OverlayOptions[] = offsets.map(([dx, dy]) => ({ input: back.data, left: pad + dx, top: pad + dy }));
    layers.push({ input: front.data, left: pad, top: pad });
    const input = await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite(layers)
        .png()
        .toBuffer();
    return { input, width, height };
};

/** In a round or oval window the text is centred (any left or right position becomes the centre of the same row) and its width is limited so it fits the curve. */
const ELLIPSE_TEXT_WIDTH = 0.75;
/** Extra room kept between the text and the curve, as a fraction of the window height. */
const ELLIPSE_INSET = 0.03;

/**
 * The caption for a round or oval window of W x H: a transparent picture the size of the window with the text already in place, so that the
 * text stays inside the curve (the render lays it at 0,0). The text is moved away from the top or bottom far enough for its width to fit there.
 */
export const drawCaptionInEllipse = async (W: number, H: number, text: string, look: TextLook, position: FlashbackCaptionPosition): Promise<Buffer> => {
    const { v } = placeOf(position);
    const centred: FlashbackCaptionPosition = v === "top" ? "top" : v === "middle" ? "middle" : "bottom";
    const { input, width, height } = await drawCaptionText(W, H, text, look, centred, W * ELLIPSE_TEXT_WIDTH);
    // The text's row nearest the edge is the widest one the curve has to let through: its half-width must be inside the half-chord at that distance.
    const ratio = Math.min(0.98, width / W);
    const fromEdge = Math.max(H * CAPTION_MARGIN, (H / 2) * (1 - Math.sqrt(1 - ratio * ratio)) + H * ELLIPSE_INSET);
    const top = v === "top" ? fromEdge : v === "middle" ? (H - height) / 2 : H - height - fromEdge;
    return sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input, left: Math.max(0, Math.round((W - width) / 2)), top: Math.max(0, Math.round(top)) }])
        .png()
        .toBuffer();
};

/** The caption as the video has it, on a transparent W x H canvas (what the viewer lays over the 16:9 area while the text is typed). */
export const drawCaptionPreview = async (
    W: number,
    H: number,
    text: string,
    look: TextLook,
    position: FlashbackCaptionPosition,
    /** Only this part of the frame (fractions) can be seen, as when a portrait photo fills a phone: the text goes inside it, wrapped to its width. */
    visible?: { x: number; y: number; w: number; h: number }
): Promise<Buffer> => {
    const box = visible ? { x: visible.x * W, y: visible.y * H, w: visible.w * W, h: visible.h * H } : { x: 0, y: 0, w: W, h: H };
    // A long text is drawn smaller until the block fits in the visible part (the composite fails when the block is bigger than the canvas).
    const room = Math.max(box.h - 2 * H * CAPTION_MARGIN, box.h / 2);
    let scale = 1;
    let block = await drawCaptionText(W, H, text, look, position, box.w, scale);
    for (let attempt = 0; attempt < MAX_FIT_ATTEMPTS && (block.width > box.w || block.height > room); attempt++) {
        scale *= Math.min(FIT_STEP, (box.w / block.width) * 0.98, (room / block.height) * 0.98);
        block = await drawCaptionText(W, H, text, look, position, box.w, scale);
    }
    const corner = captionCorner(position, box.w, box.h, block.width, block.height, H * CAPTION_MARGIN);
    return sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: block.input, left: Math.round(box.x) + corner.left, top: Math.round(box.y) + corner.top }])
        .png()
        .toBuffer();
};
