import { FlashbackCard, FlashbackCardImageSize, FlashbackStyleId } from "@pic/common";
import { randomUUID } from "crypto";
import { mkdir, rename, writeFile } from "fs/promises";
import path from "path";
import { flashbackPhotoRepo } from "../db/repositories";
import { picConfig } from "../pic.config";
import { cardBackgroundPhoto, cardVersion, drawCard } from "./flashback-card";
import { fileExists } from "./flashback-files";
import { flashbackService } from "./flashback.service";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";

/** Width of each size. `full` is the biggest the video asks for (4K); the renderer draws its own size. */
const WIDTHS: Record<FlashbackCardImageSize, number> = { thumb: 640, preview: 1920, full: 3840 };

const notFound = () => new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "There is no such card", params: { resource: "flashback card" } });

/** Drawn pictures are kept by what they are made from (rebuildable, like the rest of the render folder). */
const cacheFile = (version: string, width: number) => path.join(picConfig.renderDir, "cards", `${version}-${width}.jpg`);

/** The file of the picture, drawn when it is not there yet. Written to a temporary name first, so a half-written file is never served. */
export const ensureFile = async (file: string, draw: () => Promise<Buffer>): Promise<string> => {
    if (await fileExists(file)) return file;
    const image = await draw();
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${randomUUID()}.tmp`;
    await writeFile(temporary, image);
    await rename(temporary, file);
    return file;
};

/** The card with the item id, its Flashback's style and the photo it takes its background from; for one of the user's Flashbacks. */
const findCard = async (userId: string, itemId: number) => {
    const row = await flashbackPhotoRepo().findOneBy({ id: itemId });
    if (!row?.card) throw notFound();
    const fb = await flashbackService.findOwn(userId, row.flashbackId).catch(() => {
        throw notFound();
    });
    const items = await flashbackService.liveItems(fb.id);
    const index = items.findIndex((i) => i.id === itemId);
    if (index < 0) throw notFound();
    return { card: row.card, style: fb.style, background: cardBackgroundPhoto(items, index) };
};

/** The picture file of a card of one of the user's Flashbacks. */
export const cardImageFile = async (userId: string, itemId: number, size: FlashbackCardImageSize): Promise<string> => {
    const { card, style, background } = await findCard(userId, itemId);
    return ensureFile(cacheFile(cardVersion(card, style, background), WIDTHS[size]), () => drawCard(card, style, WIDTHS[size], background));
};

/** The picture of the card as it would look with that text (not saved). Not written to the render folder: it is drawn at every key typed and used once. */
export const cardDraftImage = async (userId: string, itemId: number, size: FlashbackCardImageSize, draft: FlashbackCard): Promise<Buffer> => {
    const { style, background } = await findCard(userId, itemId);
    const card = { title: draft.title.trim(), ...(draft.subline?.trim() ? { subline: draft.subline.trim() } : {}) };
    return drawCard(card, style, WIDTHS[size], background);
};

/**
 * What a style looks like for a Flashback: its first card's text (else the Flashback's name), on the first photo. A small picture for the style
 * picker, made with the same drawing as the cards.
 */
export const stylePreviewFile = async (userId: string, flashbackId: number, style: FlashbackStyleId): Promise<string> => {
    const fb = await flashbackService.findOwn(userId, flashbackId);
    const items = await flashbackService.liveItems(fb.id);
    const firstCard = items.find((i) => i.card)?.card;
    const card = firstCard ?? { title: fb.name?.trim() || "Flashback" };
    const background = items.find((i) => i.photo)?.photo ?? null;
    return ensureFile(cacheFile(cardVersion(card, style, background), WIDTHS.thumb), () => drawCard(card, style, WIDTHS.thumb, background));
};
