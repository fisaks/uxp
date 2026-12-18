import { HealthItem } from "@uxp/common";
import { getUxpWindow } from "@uxp/ui-lib";
import { PicStatus } from "@pic/common";
import React, { useEffect } from "react";
import { useGetStatusQuery } from "./features/status/status.api";

const APP_ID = "pic";
const POLL_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const GB = 1024 ** 3;

const SERVER_ERROR: HealthItem = { id: "pic-server", severity: "error", message: "The photo server cannot be reached" };
const SERVER_OK: HealthItem = { id: "pic-server", severity: "ok", message: "The photo server is running" };

const size = (bytes: number) => (bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`);

const trashItem = ({ trash }: PicStatus): HealthItem => {
    const id = "trash";
    if (trash.purgeError) return { id, severity: "warn", message: "The clean-up of the Trash failed, see the photo server log" };
    if (trash.count === 0) return { id, severity: "ok", message: "The Trash is empty" };
    const content = `${trash.count} photos (${size(trash.bytes)})`;
    if (trash.count <= trash.warnCount && trash.bytes <= trash.warnBytes) return { id, severity: "ok", message: `The Trash holds ${content}` };
    const daysLeft = trash.retentionDays > 0 && trash.oldestDeletedAt ? Math.ceil(trash.retentionDays - (Date.now() - Date.parse(trash.oldestDeletedAt)) / DAY_MS) : undefined;
    const when = daysLeft === undefined ? ", it is never cleaned up automatically" : daysLeft <= 0 ? ", the oldest goes at the next clean-up" : `, the oldest is deleted for good in ${daysLeft} days`;
    return { id, severity: "warn", message: `The Trash is getting full: ${content}${when}` };
};

/** The items to report: the server, the folder with the photos and the Trash. */
const healthItems = (status: PicStatus | undefined, unreachable: boolean): HealthItem[] => {
    if (unreachable || !status) return [SERVER_ERROR];
    return [
        SERVER_OK,
        status.mediaRootAvailable
            ? { id: "photo-folder", severity: "ok", message: "The photo folder can be read" }
            : { id: "photo-folder", severity: "error", message: "The photo folder cannot be read" },
        trashItem(status),
    ];
};

/**
 * Asks the photo server every minute for its status and reports it to UXP. The server cannot report its own death, so a failed
 * request is what tells that it is down. While the first answer is awaited nothing is reported.
 * The items have no timestamp, so UXP only shows a notice when a severity or a message changes.
 */
const PicHealth: React.FC = () => {
    const { data, isError } = useGetStatusQuery(undefined, { pollingInterval: POLL_MS });
    useEffect(() => {
        if (!data && !isError) return;
        getUxpWindow()?.signal.health({ appId: APP_ID, items: healthItems(data, isError), updatedAt: new Date().toISOString() });
    }, [data, isError]);
    return null;
};

export default PicHealth;
