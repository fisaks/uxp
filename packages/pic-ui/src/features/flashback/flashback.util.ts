import { flashbackVidClipPath } from "@pic/common";
import { getUxpWindow } from "@uxp/ui-lib";

/** The identifier of the VID app's route in the UXP shell; the clip page path inside it comes from pic-common. */
const VID_ROUTE_IDENTIFIER = "video";

/** Seconds as m:ss (h:mm:ss from an hour). */
export const formatDuration = (sec: number): string => {
    const total = Math.round(sec);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
};

/** The error code of a failed request (what `unwrap()` throws from the API's base query), if it has one. */
export const errorCodeOf = (e: unknown): string | undefined => (e as { error?: { code?: string } } | undefined)?.error?.code;

/** Shows a clip in the VID app, through the UXP shell (the same tab, no page reload). */
export const openVidClip = (clipId: string): void => {
    getUxpWindow()?.navigation.requestBaseNavigation("route", VID_ROUTE_IDENTIFIER, flashbackVidClipPath(clipId));
};
