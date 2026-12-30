import { flashbackBackdropFor, flashbackBackdropKey, FlashbackBackdrop, flashbackBorderKey } from "@pic/common";
import { AppErrorV2 } from "@uxp/bff-common";
import { ErrorCodes } from "@uxp/common";
import { execFile } from "child_process";
import path from "path";
import sharp from "sharp";
import { picConfig } from "../pic.config";
import { BORDER_VERSION, ensureBorderClearFiles } from "./flashback-border";
import { borderPreviewFile, borderOfKey, firstScreen, paneLayers, PREVIEW_SIZE } from "./flashback-border-images";
import { BACKDROP_VERSION, ensureBackdropFiles, ensureLoopBackdropFiles, isStillBackdrop } from "./flashback-backdrop";
import { ensureFile } from "./flashback-card-images";
import { flashbackService } from "./flashback.service";

const { WIDTH, HEIGHT } = PREVIEW_SIZE;
const BACKDROP_KEY = /^([a-z-]+)-([01])$/;

/** One frame of a video, as a PNG, at `seconds` into it. A little ffmpeg run: the pictures are small. */
const videoFrame = (file: string, seconds: number, gray = false): Promise<Buffer> =>
    new Promise((resolve, reject) => {
        execFile(
            "ffmpeg",
            ["-hide_banner", "-loglevel", "error", "-ss", String(seconds), "-i", file, "-frames:v", "1", ...(gray ? ["-vf", "format=gray"] : []), "-f", "image2pipe", "-c:v", "png", "-"],
            { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 },
            (error, stdout) => (error || !stdout.length ? reject(error ?? new Error("ffmpeg made no picture")) : resolve(stdout)),
        );
    });

/** The near layer of leaves/petals (a premultiplied colour video and its matte) as one ordinary picture with transparency. */
const nearLayer = async (colour: string, matte: string, seconds: number): Promise<Buffer> => {
    const [c, m] = await Promise.all([videoFrame(colour, seconds), videoFrame(matte, seconds, true)]);
    const rgb = await sharp(c).removeAlpha().resize(WIDTH, HEIGHT).raw().toBuffer();
    const alpha = await sharp(m).extractChannel(0).resize(WIDTH, HEIGHT).raw().toBuffer();
    const out = Buffer.alloc(WIDTH * HEIGHT * 4);
    for (let i = 0; i < WIDTH * HEIGHT; i++) {
        const a = alpha[i];
        for (let k = 0; k < 3; k++) out[i * 4 + k] = a ? Math.min(255, Math.round((rgb[i * 3 + k] * 255) / a)) : 0;
        out[i * 4 + 3] = a;
    }
    return sharp(out, { raw: { width: WIDTH, height: HEIGHT, channels: 4 } }).png().toBuffer();
};

/** What the backdrop looks like around the frame: its picture at one moment, the layers that go over the frame, and a light multiplied over all (dapple). */
const backdropPictures = async (backdrop: FlashbackBackdrop, border: NonNullable<ReturnType<typeof borderOfKey>>): Promise<{ behind: (string | Buffer)[]; front: (string | Buffer)[]; light?: Buffer }> => {
    const { id } = backdrop;
    if (isStillBackdrop(id)) {
        const files = await ensureBackdropFiles({ ...backdrop, id }, border, WIDTH, HEIGHT);
        const layers = files.layers;
        // Only snow's near layer can go in front of the frame.
        const frontOne = id === "snow" && backdrop.front ? layers.slice(-1) : [];
        return { behind: [files.background, ...layers.slice(0, layers.length - frontOne.length)], front: frontOne };
    }
    const files = await ensureLoopBackdropFiles({ ...backdrop, id }, border, WIDTH, HEIGHT);
    const at = files.loopSec / 4;
    if (files.light) return { behind: [files.light.wall], front: [], light: await sharp(await videoFrame(files.light.file, at)).resize(WIDTH, HEIGHT).png().toBuffer() };
    const loopPicture = await videoFrame(files.loop!, at);
    if (!files.front) return { behind: [loopPicture], front: [] };
    const near = await nearLayer(files.front.colour, files.front.matte, at);
    return backdrop.front ? { behind: [loopPicture], front: [near] } : { behind: [loopPicture, near], front: [] };
};

/**
 * A backdrop on the Flashback's own first photo(s) inside the Flashback's own frame, for the effect picker (`key` = `none` or `<id>-1|0`). One picture
 * at one moment, drawn small. The first time a moving one takes a few seconds to draw (aurora about 10).
 */
export const backdropPreviewFile = async (userId: string, flashbackId: number, key: string): Promise<string> => {
    const border = (await flashbackService.findOwn(userId, flashbackId)).border;
    if (!border) throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "The Flashback has no frame", params: { resource: "flashback frame" } });
    const match = BACKDROP_KEY.exec(key);
    const asked = match ? ({ id: match[1], front: match[2] === "1" } as FlashbackBackdrop) : null;
    const used = flashbackBackdropFor(border, asked);
    if (!used) {
        if (key === "none") return borderPreviewFile(userId, flashbackId, flashbackBorderKey(border));
        throw new AppErrorV2({ code: ErrorCodes.VALIDATION, message: "That effect does not fit the frame", params: { resource: "flashback effect" } });
    }
    const { shown, version } = await firstScreen(userId, flashbackId, border);
    const file = path.join(picConfig.renderDir, "backdrop-previews", `${version}-v${BORDER_VERSION}.${BACKDROP_VERSION}-${flashbackBorderKey(border)}-${flashbackBackdropKey(used)}.jpg`);
    return ensureFile(file, async () => {
        const [{ frame, mask }, pictures] = await Promise.all([ensureBorderClearFiles(border, WIDTH, HEIGHT), backdropPictures(used, border)]);
        // The photos, cut to the window by the frame's mask (an oval's box would show the photo in its corners).
        const staged = await sharp({ create: { width: WIDTH, height: HEIGHT, channels: 4, background: "#000" } }).composite(await paneLayers(border, shown)).removeAlpha().raw().toBuffer();
        const maskRaw = await sharp(mask).extractChannel(0).raw().toBuffer();
        const cut = await sharp(staged, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } }).joinChannel(maskRaw, { raw: { width: WIDTH, height: HEIGHT, channels: 1 } }).png().toBuffer();
        const [first, ...rest] = pictures.behind;
        const base = await sharp(first).resize(WIDTH, HEIGHT).removeAlpha().png().toBuffer();
        return sharp(base)
            .composite([...[...rest, cut, frame, ...pictures.front].map((input) => ({ input })), ...(pictures.light ? [{ input: pictures.light, blend: "multiply" as const }] : [])])
            .jpeg({ quality: 82 })
            .toBuffer();
    });
};
