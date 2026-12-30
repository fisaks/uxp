import { FlashbackBorder, FLASHBACK_BORDER_MATERIALS, FLASHBACK_BORDER_SHAPES } from "@pic/common";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import path from "path";
import sharp from "sharp";
import { render } from "../library/derived-images";
import { toTimelinePhoto } from "../library/photo-view";
import { picConfig } from "../pic.config";
import { BORDER_VERSION, borderWindow, ensureBorderFile } from "./flashback-border";
import { ensureFile } from "./flashback-card-images";
import { flashbackService } from "./flashback.service";

const WIDTH = 480;
const HEIGHT = 270;

/** The inverse of `flashbackBorderKey`: null = no frame. */
const borderOfKey = (key: string): FlashbackBorder | null => {
    if (key === "none") return null;
    const [shape, material, mat] = key.split("-");
    const found = {
        shape: FLASHBACK_BORDER_SHAPES.find((s) => s === shape),
        material: FLASHBACK_BORDER_MATERIALS.find((m) => m === material),
    };
    if (!found.shape || !found.material) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "Not a frame name" });
    return { shape: found.shape, material: found.material, mat: mat === "1" };
};

/**
 * What a frame looks like on the Flashback's own first photo (the first two for two ovals), for the frame picker: a small picture drawn like the video
 * draws it (photo cut to the window, the frame over it).
 */
export const borderPreviewFile = async (userId: string, flashbackId: number, key: string): Promise<string> => {
    const border = borderOfKey(key);
    const fb = await flashbackService.findOwn(userId, flashbackId);
    const photos = (await flashbackService.liveItems(fb.id)).flatMap((i) => i.photo ?? []).slice(0, border?.shape === "oval2" ? 2 : 1);
    if (!photos.length) throw new AppErrorV2({ code: ErrorCodes.NOT_FOUND, message: "The Flashback has no photos", params: { resource: "flashback photo" } });
    const version = photos.map((p) => toTimelinePhoto(p).sha256).join("-").slice(0, 80);
    const file = path.join(picConfig.renderDir, "border-previews", `${version}-v${BORDER_VERSION}-${key}.jpg`);
    return ensureFile(file, async () => {
        const window = border ? borderWindow(border, WIDTH, HEIGHT) : { x: 0, y: 0, w: WIDTH, h: HEIGHT };
        // Two ovals: the photos share the window box, one half each; the frame covers what lies between them.
        const part = Math.floor(window.w / photos.length / 2) * 2;
        const layers = await Promise.all(
            photos.map(async (photo, i) => ({
                input: await (await render(path.join(picConfig.mediaRoot ?? "", photo.relPath), photo, Math.max(window.w, window.h) * 2))
                    .resize(part, window.h, { fit: "cover" })
                    .png()
                    .toBuffer(),
                left: window.x + i * part,
                top: window.y,
            }))
        );
        const staged = await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 4, background: "#000" } }).composite(layers).png().toBuffer();
        const framed = border ? await sharp(staged).composite([{ input: await ensureBorderFile(border, WIDTH, HEIGHT) }]).png().toBuffer() : staged;
        return sharp(framed).jpeg({ quality: 82 }).toBuffer();
    });
};
