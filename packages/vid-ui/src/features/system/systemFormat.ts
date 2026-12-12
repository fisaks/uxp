import { DiskSpace } from "@vid/common";

const GB = 1024 ** 3;

export const bytesText = (bytes: number) => (bytes >= 1024 * GB ? `${(bytes / (1024 * GB)).toFixed(1)} TB` : bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);

export type DiskLevel = "ok" | "warn" | "error";

/** A disk that cannot be read or is nearly full is an error; one that is getting full is a warning (under 10 % or 50 GB free; under 2 % or 10 GB). */
export const diskLevel = (disk: DiskSpace): DiskLevel => {
    if (!disk.available) return "error";
    const share = disk.totalBytes > 0 ? disk.freeBytes / disk.totalBytes : 0;
    if (share < 0.02 || disk.freeBytes < 10 * GB) return "error";
    if (share < 0.1 || disk.freeBytes < 50 * GB) return "warn";
    return "ok";
};

export const DISK_NAMES: Record<DiskSpace["id"], string> = { media: "Media", data: "Data and cache", scratch: "Scratch" };
