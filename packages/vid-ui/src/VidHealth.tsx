import { HealthItem } from "@uxp/common";
import { getUxpWindow } from "@uxp/ui-lib";
import { VidSystemStatus } from "@vid/common";
import React, { useEffect } from "react";
import { SYSTEM_POLL_MS, useGetSystemQuery } from "./features/system/system.api";
import { DISK_NAMES, diskLevel } from "./features/system/systemFormat";

const APP_ID = "vid";

const SERVER_ERROR: HealthItem = { id: "vid-server", severity: "error", message: "The video server cannot be reached" };
const SERVER_OK: HealthItem = { id: "vid-server", severity: "ok", message: "The video server is running" };

const diskItem = (disk: VidSystemStatus["disks"][number]): HealthItem => {
    const name = DISK_NAMES[disk.id];
    const id = `${disk.id}-disk`;
    const level = diskLevel(disk);
    if (!disk.available) return { id, severity: "error", message: `${name} disk cannot be read` };
    if (level === "error") return { id, severity: "error", message: `${name} disk is almost full` };
    if (level === "warn") return { id, severity: "warn", message: `${name} disk is getting full` };
    return { id, severity: "ok", message: `${name} disk has room` };
};

const toolsItem = ({ ffmpegAvailable, ffprobeAvailable }: VidSystemStatus): HealthItem =>
    ffmpegAvailable && ffprobeAvailable
        ? { id: "tools", severity: "ok", message: "ffmpeg and ffprobe are installed" }
        : { id: "tools", severity: "error", message: "ffmpeg or ffprobe is missing" };

/** The items to report: the server, its disks (the scratch and data disks only when they are set) and the tools. */
const healthItems = (system: VidSystemStatus | undefined, unreachable: boolean): HealthItem[] => {
    if (unreachable || !system) return [SERVER_ERROR];
    return [SERVER_OK, ...system.disks.map(diskItem), toolsItem(system)];
};

/**
 * Asks the video server every minute for its status and reports it to UXP. The server cannot report its own death, so a failed
 * request is what tells that it is down. While the first answer is awaited nothing is reported.
 * The items have no timestamp, so UXP only shows a notice when a severity or a message changes.
 */
const VidHealth: React.FC = () => {
    const { data, isError } = useGetSystemQuery(undefined, { pollingInterval: SYSTEM_POLL_MS });
    useEffect(() => {
        if (!data && !isError) return;
        getUxpWindow()?.signal.health({ appId: APP_ID, items: healthItems(data, isError), updatedAt: new Date().toISOString() });
    }, [data, isError]);
    return null;
};

export default VidHealth;
