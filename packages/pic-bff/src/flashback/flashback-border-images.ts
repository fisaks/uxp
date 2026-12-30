import { FlashbackBorder, FLASHBACK_BORDER_MATERIALS, FLASHBACK_BORDER_SHAPES } from "@pic/common";
import { AppErrorV2 } from "@uxp/bff-common";
import { createHash } from "crypto";
import { ErrorCodes } from "@uxp/common";
import path from "path";
import sharp from "sharp";
import { render } from "../library/derived-images";
import { shownSize, toTimelinePhoto } from "../library/photo-view";
import { picConfig } from "../pic.config";
import { BORDER_VERSION, borderPanes, borderWindow, ensureBorderFile } from "./flashback-border";
import { ensureFile } from "./flashback-card-images";
import { screensOf } from "./flashback-pairs";
import { LiveItem, flashbackService } from "./flashback.service";

const WIDTH = 480;
const HEIGHT = 270;

/** The inverse of `flashbackBorderKey`: null = no frame. */
export const borderOfKey = (key: string): FlashbackBorder | null => {
    if (key === "none") return null;
    const [shape, material, mat] = key.split("-");
    const found = {
        shape: FLASHBACK_BORDER_SHAPES.find((s) => s === shape),
        material: FLASHBACK_BORDER_MATERIALS.find((m) => m === material),
    };
    if (!found.shape || !found.material) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "Not a frame name" });
    return { shape: found.shape, material: found.material, mat: mat === "1" };
};

/** One item's picture for a pane of w x h, made like the video makes it: a portrait or a "whole photo" on a blurred darker copy, else cut at its focus point. */
const paneImage = async (item: LiveItem, w: number, h: number): Promise<Buffer> => {
    const photo = item.photo!;
    const { width, height } = shownSize(photo);
    const portrait = width !== null && height !== null && height > width;
    const { data, info } = await (await render(path.join(picConfig.mediaRoot ?? "", photo.relPath), photo, Math.max(w, h) * 2))
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
    const raw = { raw: { width: info.width, height: info.height, channels: info.channels } };
    if (portrait || item.framing?.fit) {
        const background = await sharp(data, raw).resize(w, h, { fit: "cover" }).blur(Math.max(1, w / 64)).modulate({ brightness: 0.5 }).png().toBuffer();
        const foreground = await sharp(data, raw).resize({ width: w, height: h, fit: "inside" }).png().toBuffer();
        return sharp(background).composite([{ input: foreground }]).png().toBuffer();
    }
    const aspect = w / h;
    const cut = info.width / info.height > aspect ? { w: Math.round(info.height * aspect), h: info.height } : { w: info.width, h: Math.round(info.width / aspect) };
    return sharp(data, raw)
        .extract({
            left: Math.min(info.width - cut.w, Math.max(0, Math.round((item.framing?.focusX ?? 0.5) * info.width - cut.w / 2))),
            top: Math.min(info.height - cut.h, Math.max(0, Math.round((item.framing?.focusY ?? 0.5) * info.height - cut.h / 2))),
            width: cut.w,
            height: cut.h,
        })
        .resize(w, h)
        .png()
        .toBuffer();
};

type Shown = { shown: LiveItem[]; version: string };

/** The first screen of the Flashback's photos as the video shows it (two ovals: paired as the video pairs them), and a version that follows those photos and how they are cut. */
export const firstScreen = async (userId: string, flashbackId: number, border: FlashbackBorder | null): Promise<Shown> => {
    const fb = await flashbackService.findOwn(userId, flashbackId);
    const items = await flashbackService.liveItems(fb.id);
    const screen = screensOf(items, border).find(([left]) => items[left].photo);
    if (!screen) throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "The Flashback has no photos", params: { resource: "flashback photo" } });
    const shown = screen.flatMap((i) => (i === null ? [] : [items[i]]));
    const version = createHash("sha256")
        .update(JSON.stringify(shown.map((i) => [toTimelinePhoto(i.photo!).sha256, i.framing?.fit ?? false, i.framing?.focusX ?? null, i.framing?.focusY ?? null])))
        .digest("hex")
        .slice(0, 32);
    return { shown, version };
};

/** The photos of a screen, each cut for its own window of the frame, as layers on a WIDTH x HEIGHT picture. */
export const paneLayers = async (border: FlashbackBorder | null, shown: LiveItem[]) => {
    const window = border ? borderWindow(border, WIDTH, HEIGHT) : { x: 0, y: 0, w: WIDTH, h: HEIGHT };
    const panes = border ? borderPanes(border, WIDTH, HEIGHT) : [{ x: 0, y: 0, w: WIDTH, h: HEIGHT }];
    return Promise.all(shown.map(async (item, i) => ({ input: await paneImage(item, panes[i].w, panes[i].h), left: window.x + panes[i].x, top: window.y + panes[i].y })));
};

export const PREVIEW_SIZE = { WIDTH, HEIGHT };

/**
 * What a frame looks like on the Flashback's own photos, for the frame picker: a small picture drawn like the video draws its first screen of photos
 * (two ovals: paired as the video pairs them, a lone photo in both), each photo cut at its focus point in its own window, the frame over it.
 */
export const borderPreviewFile = async (userId: string, flashbackId: number, key: string): Promise<string> => {
    const border = borderOfKey(key);
    const { shown, version } = await firstScreen(userId, flashbackId, border);
    const file = path.join(picConfig.renderDir, "border-previews", `${version}-v${BORDER_VERSION}-${key}.jpg`);
    return ensureFile(file, async () => {
        const layers = await paneLayers(border, shown);
        const staged = await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 4, background: "#000" } }).composite(layers).png().toBuffer();
        const framed = border ? await sharp(staged).composite([{ input: await ensureBorderFile(border, WIDTH, HEIGHT) }]).png().toBuffer() : staged;
        return sharp(framed).jpeg({ quality: 82 }).toBuffer();
    });
};
