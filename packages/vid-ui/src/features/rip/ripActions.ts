import { AgentDriveParams, DiscPlanParams } from "@vid/common";
import { VideoAppBrowserWebSocketManager } from "../../app/VideoBrowserWebSocketManager";

const socket = () => VideoAppBrowserWebSocketManager.getInstance();

/** What the rip page asks of the BFF. The answers are not used: the BFF pushes the new state of the agents to every subscriber, the page included. */
export const sendAgentAction = (action: "agent_accept" | "agent_revoke" | "agent_remove", id: string) => socket().sendMessage({ action, payload: { id } });

export const sendEject = (id: string, drive: string) => socket().sendMessage({ action: "agent_eject", payload: { id, drive } });

export const sendCloseTray = (id: string, drive: string) => socket().sendMessage({ action: "agent_close_tray", payload: { id, drive } });

/** Ends an online agent. It stays linked: it is started again on its computer. */
export const sendStopAgent = (id: string) => socket().sendMessageAsync({ action: "agent_stop", payload: { id } });

/** Has an online agent look for a newer build now. How it goes shows in `AgentInfo.update`. */
export const sendUpdateAgent = (id: string) => socket().sendMessageAsync({ action: "agent_update", payload: { id } });

export const sendScan = (id: string, drive: string) => socket().sendMessage({ action: "disc_scan", payload: { id, drive } });

/** Looks the disc up on TMDB with a title or an address, or, without a query, from what the disc says about itself. */
export const sendIdentify = (id: string, drive: string, query?: string) =>
    socket().sendMessage({ action: "disc_identify", payload: { id, drive, query } });

/** Says who the disc is. The season is for a series: without it the label, the last season of the agent or the first season counts. */
export const sendChoose = (id: string, drive: string, tmdbId: number, kind: "movie" | "tv", season: number | undefined) =>
    socket().sendMessage({
        action: "disc_choose",
        payload: { id, drive, tmdbId, kind, ...(kind === "tv" && season !== undefined ? { season } : {}) },
    });

/** Changes the plan: which titles are ripped and which episode each is, the languages that are kept, the kids' flag. What is left out stays. */
export const sendPlan = (id: string, drive: string, change: Omit<DiscPlanParams, keyof AgentDriveParams>) =>
    socket().sendMessage({
        action: "disc_plan",
        payload: { id, drive, ...change, titles: change.titles?.map(({ index, selected, episode, edition }) => ({ index, selected, episode, edition })) },
    });

export const sendConfirm = (id: string, drive: string) => socket().sendMessage({ action: "disc_confirm", payload: { id, drive } });

export const sendRip = (id: string, drive: string) => socket().sendMessageAsync({ action: "disc_rip", payload: { id, drive } });

export const sendCancelRip = (id: string, drive: string) => socket().sendMessageAsync({ action: "disc_rip_cancel", payload: { id, drive } });

/** Tries the failed and stopped items of a job again. */
export const sendRetryJob = (job: string) => socket().sendMessageAsync({ action: "rip_job_retry", payload: { job } });

/** Takes an item off its job. */
export const sendStopConvert = (job: string, title: number) => socket().sendMessageAsync({ action: "rip_item_stop_convert", payload: { job, title } });
export const sendReconvertItem = (job: string, title: number) => socket().sendMessageAsync({ action: "rip_item_reconvert", payload: { job, title } });
export const sendClearTemp = (id: string) => socket().sendMessageAsync({ action: "agent_clear_temp", payload: { id } });
export const sendReplaceItem = (job: string, title: number) => socket().sendMessageAsync({ action: "rip_item_replace", payload: { job, title } });
export const sendAddEdition = (job: string, title: number, edition: string) =>
    socket().sendMessageAsync({ action: "rip_item_add_edition", payload: { job, title, edition } });
export const sendDiscardItem = (job: string, title: number) => socket().sendMessageAsync({ action: "rip_item_discard", payload: { job, title } });
