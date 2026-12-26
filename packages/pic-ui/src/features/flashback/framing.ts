import { FLASHBACK_ASPECT, FlashbackFramingRequest, TimelinePhoto } from "@pic/common";

/** The 16:9 cut of a photo as fractions of it: its size, and the place of its centre kept inside the photo. */
export const cutOf = (photo: TimelinePhoto, focusX: number | null, focusY: number | null) => {
    const aspect = (photo.width ?? 1) / (photo.height ?? 1);
    const w = aspect > FLASHBACK_ASPECT ? FLASHBACK_ASPECT / aspect : 1;
    const h = aspect > FLASHBACK_ASPECT ? 1 : aspect / FLASHBACK_ASPECT;
    const clamp = (v: number, size: number) => Math.min(1 - size / 2, Math.max(size / 2, v));
    return { w, h, x: clamp(focusX ?? 0.5, w), y: clamp(focusY ?? 0.5, h) };
};

/** A photo is cut to 16:9 in the video; only landscape photos are (a portrait always stands whole on a blurred background). */
export const canFrame = (photo: TimelinePhoto): boolean => !!photo.width && !!photo.height && photo.width >= photo.height;

/** True when the photo is not already 16:9, so there is something to choose. */
export const isMovable = (photo: TimelinePhoto): boolean => {
    const cut = cutOf(photo, null, null);
    return cut.w < 0.995 || cut.h < 0.995;
};

export const NO_FRAMING: FlashbackFramingRequest = { fit: false, focusX: null, focusY: null };
