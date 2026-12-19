import { TimelinePhoto } from "@pic/common";
import { PhotoEntity } from "../db/entities/PhotoEntity";
import { lookSuffix } from "./derived-images";

/** What the image URL carries as `?v=`: the file hash, plus the turn, red-eye fixes and adjustment the user gave the photo, so an edited photo gets new URLs and the browser fetches it again. */
export const imageVersion = (p: Pick<PhotoEntity, "sha256" | "rotation" | "redEye" | "adjust">): string => p.sha256 + lookSuffix(p);

/** The size as shown: a quarter turn swaps width and height. */
export const shownSize = (p: Pick<PhotoEntity, "width" | "height" | "rotation">) => (p.rotation === 90 || p.rotation === 270 ? { width: p.height, height: p.width } : { width: p.width, height: p.height });

/** A photo as the grid needs it. */
export const toTimelinePhoto = (p: PhotoEntity): TimelinePhoto => ({ id: p.id, sha256: imageVersion(p), ...shownSize(p), takenAt: p.takenAt.toISO()! });
