import { WebSocketAction, WebSocketMessage, WebSocketResponse } from "@uxp/common";
import {
    DiscChooseParams,
    AgentDriveParams,
    DiscPlanParams,
    DiscIdentifyParams,
    AgentInfo,
    AgentParams,
    AgentsState,
    RipItemParams,
    RipItemEditionParams,
    RipJobParams,
} from "./agent.type";
import { CastGroupMemberRun } from "./cast-group.type";
import { MovieCopyState, MovieItemParams } from "./movie.type";
import { LibraryState } from "./status.type";
import { UploadSession } from "./upload.type";
import { SubtitleSearchResult, SubtitleDownloadParams, SubtitleDownloadsState, SubtitleQueueParams, SubtitleQueueResult, SubtitleSearchParams, SubtitleLines, SubtitleLinesParams, SubtitleRetimeParams, SubtitleRemoveParams, SubtitleCue, SubtitleCuesParams, SubtitleEditParams } from "./subtitle.type";

/** A Chromecast found on the network. */
export type CastDevice = {
    /** Stable id of the device, from its mDNS record. */
    id: string;
    name: string;
    model: string;
    /** True when the device cannot play surround sound, so it gets stereo. */
    stereoOnly: boolean;
};

export type CastPlayerState = "PLAYING" | "PAUSED" | "BUFFERING" | "LOADING" | "IDLE" | "ENDED" | "FAILED";

/** The clips a Chromecast plays one after the other. `index` is the clip that plays now. */
export type CastQueue = {
    clipIds: string[];
    index: number;
    /** Repeats the whole queue: after the last clip it starts over, else it stops. */
    repeat: boolean;
};

/** A clip loaded on one Chromecast, and the queue it is part of. A device has at most one. */
export type CastSessionSnapshot = {
    deviceId: string;
    deviceName: string;
    clipId: string;
    title: string;
    state: CastPlayerState;
    positionSec: number;
    durationSec: number;
    /** Speed of the playback, 1 when missing. */
    playbackRate?: number;
    /** When the position was read, so the UI can move it on between the pushes. Epoch milliseconds. */
    updatedAt: number;
    /** The index of the subtitle the Chromecast shows (the number of the subtitle in the movie item), null for none. Missing when not known. */
    subtitle?: number | null;
    /** Why a session failed, shown in the bar. */
    error?: string;
    queue: CastQueue;
    /** Set on the row of a group of Chromecasts: the state of each member. The position and state of the row itself are those of the member furthest behind, which the others are kept in line with. */
    members?: CastGroupMemberRun[];
};

export type CastState = {
    /** False when the BFF has no address that a Chromecast can fetch the streams from. */
    configured: boolean;
    devices: CastDevice[];
    sessions: CastSessionSnapshot[];
};

/** Starts a clip on each of the devices. A device that already has a session gets the new clip instead. */
export type CastStartRequest = {
    clipId: string;
    deviceIds: string[];
    /** Where to start, in seconds. Used for the handover from the browser. */
    positionSec?: number;
};

/** Changes the queue of a device. `replace` starts the clips on the device, the others need a queue that plays. */
export type CastQueueRequest =
    | { action: "replace"; clipIds: string[]; positionSec?: number }
    /** Puts the clips after the one that plays. */
    | { action: "next"; clipIds: string[] }
    | { action: "append"; clipIds: string[] }
    | { action: "remove"; index: number }
    | { action: "move"; from: number; to: number }
    /** Plays the clip at the index. */
    | { action: "jump"; index: number }
    | { action: "repeat"; repeat: boolean };

export type CastDeviceParams = {
    deviceId: string;
};

export type CastSeekRequest = {
    positionSec: number;
};

/** The speeds a cast can be set to. */
export const CAST_PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2];

/** The speeds a browser video can be set to: a browser goes much faster than a Chromecast. */
export const BROWSER_PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2, 4, 8, 16];

export type CastSubtitleRequest = {
    /** The index of the subtitle of the film, null for none. */
    subtitle: number | null;
};

export type CastRateRequest = {
    rate: number;
};

export type VideoAppRequestMessage<Action extends WebSocketAction<VideoAppActionPayloadRequestMap>> = WebSocketMessage<
    Action,
    VideoAppActionPayloadRequestMap
>;
export type VideoAppResponseMessage<Action extends WebSocketAction<VideoAppActionPayloadResponseMap>> = WebSocketResponse<
    Action,
    VideoAppActionPayloadResponseMap
>;

/** What a Chromecast plays right now, whoever cast it. */
export type ChromecastPlayback = {
    state: "PLAYING" | "PAUSED" | "BUFFERING" | "IDLE";
    title: string;
    subtitle?: string;
    imageUrl?: string;
    positionSec: number;
    durationSec?: number;
    /** What the app on the device accepts. A button for the rest has no use. */
    commands: { pause: boolean; seek: boolean };
    /** Set when it is a clip of the library. */
    clipId?: string;
    /** When the position was read, epoch milliseconds, so the UI can move it on between the pushes. */
    updatedAt: number;
};

/** A Chromecast with what is known of the device itself and of what runs on it. */
export type ChromecastInfo = {
    id: string;
    name: string;
    model: string;
    ip: string;
    reachable: boolean;
    firmware?: string;
    uptimeSec?: number;
    wifiSignalDbm?: number;
    hasUpdate?: boolean;
    /**
     * Whether the device takes the restart call. Google TV and Android TV models do not answer the Wi-Fi fields and refuse the call,
     * so a device that reports a Wi-Fi signal does. Undefined until the device info has been read.
     */
    canRestart?: boolean;
    /**
     * Power control of a Philips TV through its own network interface: "unavailable" when the device has none (the field is then
     * left out of the UI), "unpaired" until the TV has been paired with a PIN, "paired" after.
     */
    powerControl?: "unavailable" | "unpaired" | "paired";
    /** What a paired TV says about itself, read now and then. */
    powerState?: "On" | "Standby";
    /** The device cannot play surround sound: a cast to it gets a stereo downmix of the film. */
    stereoOnly: boolean;
    /** Name of the running app, null when only the backdrop shows. */
    app: string | null;
    playback: ChromecastPlayback | null;
};

export type TvPairConfirmRequest = {
    pin: string;
};

export type TvPowerRequest = {
    state: "On" | "Standby";
};

export type CastStereoRequest = {
    stereoOnly: boolean;
};

export type ChromecastsState = {
    devices: ChromecastInfo[];
};

export type VideoAppActionPayloadRequestMap = {
    /** Starts the live cast updates. The response is the current state. */
    cast_subscribe: Record<string, never>;
    /** Starts the live updates of the Chromecast page. The response is the current state. */
    chromecasts_subscribe: Record<string, never>;
    /** Where the copies of a film with another audio track or in stereo stand: made, being made, failed, or not made. Later changes come as `movie_copy_state`. */
    movie_copies: MovieItemParams;
    /** The copies of all films that are waiting or being made now, for the queue page and its tile. Later changes come as `movie_copy_state`. */
    movie_copy_jobs: Record<string, never>;
    /** Starts the live updates of the library scan. The response is the current state. */
    library_subscribe: Record<string, never>;
    /** Starts the live updates of the rip agents. The response is the current state. */
    agents_subscribe: Record<string, never>;
    /** Accepts a pending agent. Any logged in user. */
    agent_accept: AgentParams;
    /** Revokes an agent: it is disconnected at once and cannot link again with that key. Any logged in user. */
    agent_revoke: AgentParams;
    /** Takes a revoked agent off the list. Any logged in user. */
    agent_remove: AgentParams;
    /** Deletes the files the agent still has for titles that VID has no item for. */
    agent_clear_temp: AgentParams;
    /** Opens the tray of a drive of an online agent. */
    agent_eject: AgentDriveParams;
    /** Pulls the tray of a drive of an online agent in. */
    agent_close_tray: AgentDriveParams;
    /** Ends an online agent, as Ctrl+C does. It is not revoked: it links again when it is started. */
    agent_stop: AgentParams;
    /** Has an online agent look for a newer build now. It still waits until its work has ended. The answer arrives in `agents_state`. */
    agent_update: AgentParams;
    /** Scans the disc in a drive of an online agent: lists its titles. The result arrives in `agents_state`. */
    disc_scan: AgentDriveParams;
    /** Looks the disc up on TMDB again with the text or address the user gives, or from what the disc says about itself when there is none. The result arrives in `agents_state`. */
    disc_identify: DiscIdentifyParams;
    /** Says who the disc is (a candidate of the identity): makes the plan of what to rip. For a series the season is the one given. */
    disc_choose: DiscChooseParams;
    /** Replaces which titles are ripped and which episode each is. */
    disc_plan: DiscPlanParams;
    /** Confirms the plan of a series and moves the session of the agent on past its last episode. */
    disc_confirm: AgentDriveParams;
    /** Rips the titles of the confirmed plan of the disc on its agent. Progress arrives in `agents_state`. */
    disc_rip: AgentDriveParams;
    /** Stops the rip of the disc. */
    disc_rip_cancel: AgentDriveParams;
    /** Tries the failed and stopped items of a job again: the conversion where the file is there, else the titles are ripped again, in one run (the same disc must be in the drive). */
    rip_job_retry: RipJobParams;
    /** Takes an item that is done, failed, canceled or waiting off its job. The job goes with its last item. */
    rip_item_discard: RipItemParams;
    rip_item_replace: RipItemParams;
    /** For an item that failed because the library has its file: files the new file as another edition of the film, under this label. */
    rip_item_add_edition: RipItemEditionParams;
    /** Makes the MP4 of a title again from its MKV on the agent: for an item that failed, or whose MP4 is made and waits to be filed. */
    rip_item_reconvert: RipItemParams;
    /** Stops the conversion that the agent runs for an item. The item is then `stopped` and keeps its MKV, until it is converted again or discarded. */
    rip_item_stop_convert: RipItemParams;
    /** Starts the live updates of the subtitle downloads. The response is the current state. */
    subtitles_subscribe: Record<string, never>;
    /** Starts the hints that what a user can continue has changed. */
    resume_subscribe: Record<string, never>;
    /** Searches the subtitles of a language for a film or episode. Searching costs no download. */
    subtitle_search: SubtitleSearchParams;
    /** Puts subtitles in the download queue. An entry without a file id gets the best subtitle the worker finds. */
    subtitle_queue: SubtitleQueueParams;
    /** Takes a download off the queue: stops it when it is waiting or running, removes it when it is finished. */
    subtitle_cancel: SubtitleDownloadParams;
    /** Tries a failed, not found or needs-attention download again. */
    subtitle_retry: SubtitleDownloadParams;
    /** Takes the finished downloads off the list. */
    subtitle_clear_done: Record<string, never>;
    /** The first and the last lines of a subtitle of an item. */
    subtitle_lines: SubtitleLinesParams;
    /** Moves the times of a subtitle of an item, and stretches them when two lines are given. The file is rewritten. */
    subtitle_retime: SubtitleRetimeParams;
    /** Deletes a downloaded subtitle of an item and remembers its file as rejected for the item. A subtitle that was not downloaded is refused. */
    subtitle_remove: SubtitleRemoveParams;
    /** Every line of a subtitle of an item as it is in the file, for editing the text. */
    subtitle_cues: SubtitleCuesParams;
    /** Changes the text of lines of a subtitle of an item, any subtitle. The file is rewritten in one go, the times stay. */
    subtitle_edit: SubtitleEditParams;
};

export type VideoAppActionPayloadResponseMap = {
    cast_subscribe: CastState;
    /** Pushed to subscribers whenever a device appears or goes, or a session changes. */
    cast_state: CastState;
    chromecasts_subscribe: ChromecastsState;
    /** Pushed to subscribers whenever something but the position of a Chromecast changes. */
    chromecasts_state: ChromecastsState;
    /** Pushed to the user who uploaded when their finished upload is `done` or `failed`. No subscribing: it goes to every connection of that user. */
    upload_state: UploadSession;
    movie_copies: MovieCopyState[];
    movie_copy_jobs: MovieCopyState[];
    /** Pushed to every connection when the making of a copy of a film with another audio track starts, moves on, is done or fails. */
    movie_copy_state: MovieCopyState;
    library_subscribe: LibraryState;
    /** Pushed to every connection when a scan of the media folders starts and when it is done. */
    library_state: LibraryState;
    agents_subscribe: AgentsState;
    /** Pushed to subscribers whenever an agent registers, is accepted or revoked, or goes online or offline. */
    agents_state: AgentsState;
    agent_accept: AgentInfo;
    agent_revoke: AgentInfo;
    agent_remove: Record<string, never>;
    agent_clear_temp: Record<string, never>;
    agent_eject: Record<string, never>;
    agent_close_tray: Record<string, never>;
    agent_stop: Record<string, never>;
    agent_update: Record<string, never>;
    disc_scan: Record<string, never>;
    disc_identify: Record<string, never>;
    disc_choose: Record<string, never>;
    disc_plan: Record<string, never>;
    disc_confirm: Record<string, never>;
    disc_rip: Record<string, never>;
    disc_rip_cancel: Record<string, never>;
    rip_job_retry: Record<string, never>;
    rip_item_discard: Record<string, never>;
    rip_item_replace: Record<string, never>;
    rip_item_add_edition: Record<string, never>;
    rip_item_reconvert: Record<string, never>;
    rip_item_stop_convert: Record<string, never>;
    subtitles_subscribe: SubtitleDownloadsState;
    resume_subscribe: Record<string, never>;
    /** Pushed to subscribers when someone's place in a film, episode or clip is saved. It tells nothing of whose: the pages ask for their own user again. */
    resume_state: Record<string, never>;
    /** Pushed to subscribers whenever a download is added, changes or is removed. */
    subtitles_state: SubtitleDownloadsState;
    subtitle_search: SubtitleSearchResult;
    /** The entries that were queued. An entry that was refused is left out. */
    subtitle_queue: SubtitleQueueResult;
    subtitle_cancel: Record<string, never>;
    subtitle_retry: Record<string, never>;
    subtitle_clear_done: Record<string, never>;
    subtitle_lines: SubtitleLines;
    subtitle_retime: Record<string, never>;
    subtitle_remove: Record<string, never>;
    subtitle_cues: SubtitleCue[];
    subtitle_edit: Record<string, never>;
};
