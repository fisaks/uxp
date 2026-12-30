import { FLASHBACK_ASPECT, FlashbackFramingRequest, TimelinePhoto } from "@pic/common";

/** The cut of a photo (16:9, or the window of the frame: `frameAspect` = width / height) as fractions of it: its size, and the place of its centre kept inside the photo. */
export const cutOf = (photo: TimelinePhoto, focusX: number | null, focusY: number | null, frameAspect = FLASHBACK_ASPECT) => {
    const aspect = (photo.width ?? 1) / (photo.height ?? 1);
    const w = aspect > frameAspect ? frameAspect / aspect : 1;
    const h = aspect > frameAspect ? 1 : aspect / frameAspect;
    const clamp = (v: number, size: number) => Math.min(1 - size / 2, Math.max(size / 2, v));
    return { w, h, x: clamp(focusX ?? 0.5, w), y: clamp(focusY ?? 0.5, h) };
};

/** A photo is cut to 16:9 in the video; only landscape photos are (a portrait always stands whole on a blurred background). */
export const canFrame = (photo: TimelinePhoto): boolean => !!photo.width && !!photo.height && photo.width >= photo.height;

/** True when the photo is not already the shape of the frame, so there is something to choose. */
export const isMovable = (photo: TimelinePhoto, frameAspect = FLASHBACK_ASPECT): boolean => {
    const cut = cutOf(photo, null, null, frameAspect);
    return cut.w < 0.995 || cut.h < 0.995;
};

export const NO_FRAMING: FlashbackFramingRequest = { fit: false, focusX: null, focusY: null };
