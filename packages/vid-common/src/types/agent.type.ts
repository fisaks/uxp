import { MovieCategory } from "./movie.type";
import { ProbeResult } from "./probe.type";

/** `pending` until a user accepts the agent in the UI. Nothing of a pending agent is trusted. `revoked` is final for that key. */
export type AgentStatus = "pending" | "accepted" | "revoked";

/** Sent by an agent on its first start, and again by a pending agent to find out whether it has been accepted. */
export type AgentRegisterRequest = {
    /** The Ed25519 public key: SPKI DER, base64. */
    publicKey: string;
    /** What the user sees in the UI, normally the name of the computer. */
    name: string;
    version: string;
};

export type AgentRegisterResponse = {
    id: string;
    status: AgentStatus;
};

/** An optical drive of an agent. */
export type AgentDrive = {
    /** What eject takes, e.g. `E:`. */
    id: string;
    hasDisc: boolean;
    /** The volume label of the disc. */
    label?: string;
    /** The name a Blu-ray gives itself, when it has one. */
    title?: string;
};

/** One stream of a title on a disc. */
export type DiscStream = {
    type: "video" | "audio" | "subtitles" | "other";
    /** ISO 639-2 code as the disc gives it, e.g. `eng`. */
    language?: string;
    /** Short codec name as MakeMKV gives it, e.g. `DTS-HD MA`. */
    codec?: string;
    /** Audio only. */
    channels?: number;
    /** Video only, e.g. `1920x1080`. */
    size?: string;
    /** Video only, e.g. `23.976 (24000/1001)`. */
    frameRate?: string;
};

/** One title (a playlist on a Blu-ray, a program chain on a DVD) as MakeMKV lists it. */
export type DiscTitle = {
    /** MakeMKV's title number: what a rip of this title takes. */
    index: number;
    name?: string;
    durationSeconds: number;
    sizeBytes: number;
    chapters: number;
    /** The playlist or program, e.g. `00800.mpls`. */
    sourceFile?: string;
    streams: DiscStream[];
};

/** What the agent found on a disc. */
export type DiscScan = {
    /** E.g. `Blu-ray disc`, `DVD disc`. */
    discType?: string;
    /** The name MakeMKV gives the disc. */
    name?: string;
    titles: DiscTitle[];
};

/** Sent by the agent when a scan it was asked for is done. */
export type AgentScanResultMessage = {
    type: "scan_result";
    drive: string;
    /** Missing when the scan failed. */
    disc?: DiscScan;
    error?: string;
};

/** Sent by the agent now and then while a scan runs. */
export type AgentScanProgressMessage = {
    type: "scan_progress";
    drive: string;
    /** 0 to 100, of the whole scan. */
    percent: number;
    /** What MakeMKV says it is doing. */
    stage?: string;
};

/** Sent to the agent to scan the disc in a drive. */
export type AgentScanMessage = {
    type: "scan";
    drive: string;
};

/**
 * What VID makes of a title. `main`: the feature of a film. `episode`: a candidate for an episode. `extra`: short, or longer than
 * an episode but not the feature. `playAll`: the episodes in one, would be ripped twice. `duplicate`: the same content as an earlier title.
 */
export type TitleRole = "main" | "episode" | "extra" | "playAll" | "duplicate";

/** A guess about the whole disc, from its titles. */
export type DiscKind = "movie" | "series" | "unknown";

export type ClassifiedTitle = DiscTitle & {
    role: TitleRole;
    /** For `duplicate`: the title it repeats. */
    duplicateOf?: number;
};

export type ClassifiedDisc = Omit<DiscScan, "titles"> & {
    kind: DiscKind;
    titles: ClassifiedTitle[];
};

/** The scan of the disc in a drive. It is dropped when the disc is taken out or changed. */
export type DriveScan = { state: "scanning"; percent?: number; stage?: string } | { state: "failed"; error: string } | { state: "done"; disc: ClassifiedDisc };

/** A film or series of TMDB that the disc may be. */
export type DiscMatch = {
    tmdbId: number;
    kind: "movie" | "tv";
    title: string;
    year: number | null;
    overview: string | null;
    posterPath: string | null;
    /** Of the film, or of an episode of the series. Null when TMDB has none. */
    runtimeMinutes: number | null;
    /** A film: the feature of the disc is as long as `runtimeMinutes`, or as long as it is after the PAL speed-up. Always false for a series. */
    runtimeFits: boolean;
    /** A series: how many seasons TMDB lists (the specials are not counted). Null when it does not say. */
    seasons: number | null;
    /** The language of the film or series, ISO 639-2 (`kor`). Null when TMDB has none or it has no three-letter code here. */
    originalLanguage: string | null;
};

/** Who the disc is. `sure`: the text and the runtime leave no doubt, the user need not look. */
export type DiscIdentity =
    | { state: "searching" }
    | { state: "failed"; error: string }
    | { state: "done"; query: string; sure: boolean; matches: DiscMatch[]; season?: number; disc?: number; /** The user searched: not what the disc says about itself. */ manual?: boolean };

/** An episode of a season on TMDB. */
export type SeasonEpisode = {
    number: number;
    name: string;
    runtimeMinutes: number | null;
};

/** What to rip of one title of the disc. */
export type TitlePlan = {
    /** MakeMKV's title number. */
    index: number;
    selected: boolean;
    /** Series only: the episode of the season the title is. */
    episode?: number;
    /** Film only, when two or more titles are selected: the label of the edition the title is (`Special Edition`). `Theatrical` (any case) or nothing is the film's normal file, filed without a label. */
    edition?: string;
    /** Where this disc's own earlier item of the title is, when it has one (ripped, on its way, failed or in the library). Added when the plan is sent to the page, never saved or sent back. */
    existing?: RipItemState;
};

/** Something the user should look at before the plan is confirmed. */
export type PlanWarning =
    | { type: "noEpisode"; title: number }
    /** The season has no such episode on TMDB. */
    | { type: "unknownEpisode"; title: number; episode: number }
    | { type: "duplicateEpisode"; episode: number }
    /** A film with several titles selected: a title has no edition, or two have the same one. */
    | { type: "noEdition"; title: number }
    /** A film: two titles have the same edition label. */
    | { type: "duplicateEdition"; edition: string }
    /** The title is not as long as the episode, even after the PAL speed-up. */
    | { type: "runtime"; title: number; episode: number; titleMinutes: number; episodeMinutes: number }
    /** A film only: it is in the library already, or another disc is ripping it. */
    | { type: "filmTaken"; by: "claim" | "library" }
    /** The label of the disc says another season than the one chosen. */
    | { type: "labelSeason"; label: number; chosen: number }
    /** The episode is claimed by the plan of another disc, or is in the library already. */
    | { type: "episodeTaken"; title: number; episode: number; by: "claim" | "library" };

/** What is to be ripped of the disc, once the user has chosen who the disc is. */
export type DiscPlan = {
    match: DiscMatch;
    /** Series only. */
    season?: number;
    /** The episodes of the season; empty when TMDB has no such season. */
    episodes: SeasonEpisode[];
    titles: TitlePlan[];
    /** The languages (ISO 639-2) whose audio is kept, one track each. The original language of the match is always one. */
    audioLanguages: string[];
    /** The language (ISO 639-2) the user made the default (first) track instead of the original language of the match. Always one of `audioLanguages`. */
    defaultAudioLanguage?: string;
    /** The languages (ISO 639-2) whose subtitles are kept. */
    subtitleLanguages: string[];
    /** A film only: it goes to the kids' movies. */
    kids?: boolean;
    warnings: PlanWarning[];
    /** A film is confirmed by choosing it. A series is confirmed by the user once the table is right. */
    confirmed: boolean;
};

/** The season of a series an agent worked on last: what its "Continue" button offers. Which episodes are free is not the agent's business, see the claims. */
export type LastSeries = {
    tmdbId: number;
    title: string;
    season: number;
};

/** A title the agent saved: the MKV file stays on the agent's computer. */
export type RippedTitle = {
    /** MakeMKV's title number. */
    title: number;
    sizeBytes: number;
};

/** How fast a rip reads: bytes per second, and the seconds that are left at that speed. Not saved. */
export type RipSpeed = {
    bytesPerSecond: number;
    remainingSeconds: number;
};

/** The rip of the confirmed plan of the disc in a drive. Dropped with the plan when the disc leaves. */
export type DriveRip =
    | {
          state: "ripping";
          /** The title that is being saved, and how far it has come. */
          title: number;
          /** Which of the titles to rip it is (1-based) and how many there are. */
          position: number;
          total: number;
          percent?: number;
          stage?: string;
          /** Of the whole rip: what is left of this title and the titles after it. */
          speed?: RipSpeed;
          /** The user stopped it: the agent has not said that it has yet. */
          canceling?: boolean;
      }
    | { state: "failed"; error: string }
    | { state: "done"; files: RippedTitle[] };

/**
 * Where an item is on its way to the library. `ripping` > `ripped` (the MKV is on the agent's computer) > `converting` (on the agent, until
 * the MP4 has arrived) > `verifying` > `filing` > `done`. `waiting-for-agent`: the agent is offline. `failed` and `canceled` keep the item
 * (and, for `failed`, the episode it claimed) until the user retries or discards it. `stopped`: the user stopped its conversion; the MKV is on the agent
 * and the item waits, keeping its episode, until the user converts it again or discards it.
 */
export type RipItemState = "ripping" | "ripped" | "converting" | "stopped" | "verifying" | "filing" | "done" | "failed" | "canceled" | "waiting-for-agent";

/** One title of a job: one film or one episode. */
export type RipItem = {
    /** MakeMKV's title number. Unique within the job. */
    title: number;
    /** Series only. */
    episode?: number;
    category: MovieCategory;
    /** Where the converted file goes, inside the folder of the category, e.g. `Title (2001)/Title (2001).mp4`. Decided when the job is made; only Add as edition changes it, for a film whose file the library has already. */
    file: string;
    state: RipItemState;
    /** 0 to 100 of the step the item is in. Not saved. */
    percent?: number;
    /** What the agent says it is doing while the item rips, e.g. `Opening disc`. Not saved. */
    stage?: string;
    /** Which step of how many the item is in (opening the disc, saving, then the phases of the conversion). `steps` grows once the conversion says more. Not saved. */
    step?: number;
    steps?: number;
    /** While the title is being saved: how fast, and how long what is left of it takes. Not saved. */
    speed?: RipSpeed;
    error?: string;
    /** The item failed because the library has its file (or a subtitle file of it) already: Replace is possible. */
    libraryTaken?: boolean;
    /** The MKV the rip saved. */
    sizeBytes?: number;
    /** The MP4 the conversion made, from the moment it is made until the item is filed. */
    outputBytes?: number;
};

/** What the plan of one disc turned into: it stays until its items are filed or discarded. A job belongs to the agent and the drive that ripped it. */
export type RipJob = {
    id: string;
    agentId: string;
    drive: string;
    /** The volume label of the disc. Together with `signature` it tells that it is the same disc again. */
    label?: string;
    /** What the titles of the scan say about the disc (discs of a set often share the label). A job without one never counts as the disc in the drive. */
    signature?: string;
    match: Pick<DiscMatch, "tmdbId" | "kind" | "title" | "year" | "originalLanguage">;
    season?: number;
    audioLanguages: string[];
    /** Overrides the original language of the match as the default audio track. */
    defaultAudioLanguage?: string;
    subtitleLanguages: string[];
    /** Epoch milliseconds. */
    createdAt: number;
    items: RipItem[];
};

/** A drive as the UI sees it. */
export type AgentDriveInfo = AgentDrive & {
    scan?: DriveScan;
    /** Set once the scan is done. */
    identity?: DiscIdentity;
    /** Set once the user has chosen who the disc is. */
    plan?: DiscPlan;
    /** Set once the plan is being ripped. */
    rip?: DriveRip;
};

/** An agent as the UI sees it. */
export type AgentInfo = {
    id: string;
    name: string;
    /** sha256 of the public key, hex. The user compares it with the one the agent shows before accepting. */
    fingerprint: string;
    status: AgentStatus;
    version: string;
    /** Has an open, authenticated connection right now. */
    online: boolean;
    /** Epoch milliseconds of the last registration or connection. */
    lastSeen: number;
    /** What the agent last reported. Empty while it is offline. */
    drives: AgentDriveInfo[];
    /** The season of a series the agent confirmed a plan for last. */
    lastSeries?: LastSeries;
    /** The temp folder of an online agent that has reported it. */
    temp?: AgentTempInfo;
    /** What the agent last said about its update. Gone when it goes offline. */
    update?: { state: AgentUpdateStateName; error?: string };
    /** The version of the build VID has for agents, when it has one. The agent is out of date when it differs from `version`. */
    latestVersion?: string;
};

/** The disk the agent rips to. `leftovers` are files the agent still has for titles that VID has no item for (discarded while it was offline). */
export type AgentTempInfo = {
    usedBytes: number;
    freeBytes: number;
    leftovers: { count: number; bytes: number };
};

export type AgentsState = {
    /** The address the installer of this VID's agent registers on the Windows computer: opening it starts the agent there. It follows `VID_AGENT_INSTANCE`. */
    startUrl: string;
    agents: AgentInfo[];
    /** The rip jobs, oldest first: what has been ripped and what is waiting to be converted and filed. */
    jobs: RipJob[];
};

export type AgentParams = {
    /** The `id` of the agent: the first 16 characters of the sha256 fingerprint of its public key. */
    id: string;
};

export type AgentDriveParams = AgentParams & {
    /** The drive of the agent to act on, by its drive letter, e.g. `E:`. */
    drive: string;
};

export type DiscChooseParams = AgentDriveParams & {
    tmdbId: number;
    kind: "movie" | "tv";
    /** Series only. */
    season?: number;
};

export type DiscPlanParams = AgentDriveParams & {
    /** Without it only the languages and `kids` change: a series stays confirmed. */
    titles?: TitlePlan[];
    audioLanguages?: string[];
    /** Makes this language the default audio track instead of the original language; it is kept, and the original language is then not forced. */
    defaultAudioLanguage?: string;
    subtitleLanguages?: string[];
    kids?: boolean;
};

export type DiscIdentifyParams = AgentDriveParams & {
    /** A title to search for, or the address of a TMDB page (`https://www.themoviedb.org/movie/603-the-matrix`). Without it the disc is looked up from what it says about itself again. */
    query?: string;
};

/** The first message of the agent connection (`/agent-ws`): the agent must sign the nonce. */
export type AgentChallengeMessage = {
    type: "challenge";
    /** 32 random bytes, base64. */
    nonce: string;
};

/** The answer: the Ed25519 signature, base64, over `AGENT_AUTH_CONTEXT` + the decoded nonce bytes. */
export type AgentAuthMessage = {
    type: "auth";
    id: string;
    signature: string;
    version: string;
};

/** Sent when the signature is right and again before the token expires. The agent sends the token as `Authorization: Bearer` on the HTTP calls. */
export type AgentTokenMessage = {
    type: "token";
    token: string;
    /** Epoch milliseconds. */
    expiresAt: number;
};

/** Sent after the token, only when VID has a MakeMKV key. The agent writes it into MakeMKV if it differs. Never logged. */
export type AgentMakeMkvKeyMessage = {
    type: "makemkv_key";
    key: string;
};

/** Sent by the agent when the connection is up and whenever a drive or a disc changes. */
export type AgentDrivesMessage = {
    type: "drives";
    drives: AgentDrive[];
};

/** Sent to the agent to open the tray of a drive. */
export type AgentEjectMessage = {
    type: "eject";
    drive: string;
};

/** Sent to the agent to pull the tray of a drive in. */
export type AgentCloseTrayMessage = {
    type: "close_tray";
    drive: string;
};

/** Sent to the agent to end it, the way Ctrl+C does. It stays linked: starting it again is enough. */
export type AgentStopMessage = {
    type: "stop";
};

/** Sent to the agent to look for a newer build now, instead of when its 30 minute timer runs out. It still waits for work to end. */
export type AgentUpdateNowMessage = {
    type: "update";
};

/** Where the update of an agent stands. */
export type AgentUpdateStateName = "current" | "waiting" | "downloading" | "failed";

/** Sent by the agent at every check for a newer build and when it moves on to the next stage of one. */
export type AgentUpdateStateMessage = {
    type: "update_state";
    state: AgentUpdateStateName;
    /** Only with `failed`. */
    error?: string;
};

/** Sent to the agent to save titles of the disc in a drive as MKV files. */
export type AgentRipMessage = {
    type: "rip";
    drive: string;
    /** The job the titles belong to. The agent hands it back with every file it reports. */
    job: string;
    /** MakeMKV's title numbers, in the order they are ripped. */
    titles: number[];
    /** What the titles take on the agent's disk, as far as the scan says. The agent refuses the rip when it has less room. */
    needBytes?: number;
};

/** Sent to the agent to stop the rip of a drive. The agent still answers with `rip_result`. */
export type AgentRipCancelMessage = {
    type: "rip_cancel";
    drive: string;
};

/** Sent by the agent now and then while it rips. */
export type AgentRipProgressMessage = {
    type: "rip_progress";
    drive: string;
    /** The title that is being saved. */
    title: number;
    /** 0 to 100, of that title. Missing while the agent prepares the title (opens the disc, about 50 s): there is no way to tell how far that is. */
    percent?: number;
    stage?: string;
};

/** Sent by the agent when a rip is over: `files` when all titles were saved, else `error`. Nothing is kept of a failed rip. */
export type AgentRipResultMessage = {
    type: "rip_result";
    drive: string;
    files?: RippedTitle[];
    error?: string;
};

/** Sent by the agent when a title is saved: the MKV is on its computer, and ffprobe says what is in it. */
export type AgentRipTitleSavedMessage = {
    type: "rip_title_saved";
    drive: string;
    job: string;
    title: number;
    sizeBytes: number;
    probe: ProbeResult;
};

/**
 * Where a title is on the agent's disk: `ripping`, `ripped` (the MKV waits for its conversion), `converting`, `converted` (the MP4 is made and
 * waits to go to VID). `failed` keeps only the reason: nothing of the title is left.
 */
export type AgentItemState = "ripping" | "ripped" | "converting" | "converted" | "failed";

/** One title the agent has, or had, on its disk. */
export type AgentItem = {
    job: string;
    title: number;
    state: AgentItemState;
    sizeBytes?: number;
    /** Size of the MP4, for `converted`. */
    outputBytes?: number;
    error?: string;
    /** ffprobe of the MKV, for every state but `ripping` and `failed`. */
    probe?: ProbeResult;
};

/**
 * Sent by the agent when it connects and whenever the list changes: everything it has on its disk for VID. VID takes it as the truth about
 * the files, so it finds out about what happened while it was not connected.
 */
export type AgentItemsMessage = {
    type: "items";
    items: AgentItem[];
};

/** Sent by the agent when it connects and when it changes: what its temp folder takes and what is free on that disk. */
export type AgentSpaceMessage = {
    type: "space";
    usedBytes: number;
    freeBytes: number;
};

/** Sent to the agent to make the MP4 of a saved title. `{input}` and `{output}` in the arguments are the files; nothing else is a placeholder. */
export type AgentConvertMessage = {
    type: "convert";
    job: string;
    title: number;
    ffmpegArgs: string[];
    /** Text subtitle tracks that become WebVTT files. `suffix` is the end of the file name, after the base name of the MP4. */
    subtitleTracks: Array<{ suffix: string; ffmpegArgs: string[] }>;
    /** Picture subtitle tracks the agent reads with OCR into WebVTT files, named like the text ones. `stream` counts among the subtitle streams. */
    pictureSubtitles: Array<{ suffix: string; language: string; stream: number; codec: string }>;
    /** What the MP4 must have, for VID to check it. */
    expected: { durationSeconds: number; audioTracks: number };
};

/** Sent by the agent now and then while it converts. */
export type AgentConvertProgressMessage = {
    type: "convert_progress";
    job: string;
    title: number;
    /** 0 to 100 of the stage. */
    percent: number;
    /** What the agent is doing when it is not making the MP4, e.g. `Reading subtitles (eng)`; the percent then counts that. */
    stage?: string;
    /** The phase of the conversion (1 is the MP4, then one per subtitle language that is read) and how many phases the agent will run. */
    phase?: number;
    phases?: number;
    /** The agent is sending the files to VID: the last step of the item, the percent counts all its files. */
    upload?: boolean;
    /** While `upload`: how fast the files go to VID, and how long the rest takes at that speed. */
    speed?: RipSpeed;
};

/** Sent by the agent when a conversion it was asked for is over. The MP4 follows by upload, which is what `error` missing promises. */
export type AgentConvertResultMessage = {
    type: "convert_result";
    job: string;
    title: number;
    error?: string;
    /** Size of the MP4 that was made. */
    outputBytes?: number;
};

/** Sent to the agent when an item is in the library: it deletes its MKV and MP4. VID repeats it when the agent reports an item that is done. */
export type AgentItemFiledMessage = {
    type: "item_filed";
    job: string;
    title: number;
};

/** Sent to the agent when an item is discarded: it deletes its MKV, MP4 and subtitle files, unless it is ripping or converting them. */
export type AgentItemRemoveMessage = {
    type: "item_remove";
    job: string;
    title: number;
};

/** Sent to the agent to end the conversion of a title that it runs now. The MKV is kept; what was made of the MP4 is deleted. */
export type AgentConvertCancelMessage = {
    type: "convert_cancel";
    job: string;
    title: number;
};

/** Sent to the agent to throw away the MP4 of a title and keep its MKV: VID converts it again after this. */
export type AgentItemReconvertMessage = {
    type: "item_reconvert";
    job: string;
    title: number;
};

/** What VID sends to an agent besides the answers to its requests of the first steps (`token`, `eject`, `scan`, `rip`). */
export type AgentWorkMessage =
    | AgentConvertMessage
    | AgentConvertCancelMessage
    | AgentItemFiledMessage
    | AgentItemRemoveMessage
    | AgentItemReconvertMessage;

/** The largest file a rip upload takes: 100 GiB (107 374 182 400 bytes). A Blu-ray or UHD copy can pass 50; the free space of the library is the real limit. */
export const RIP_UPLOAD_MAX_BYTES = 100 * 1024 * 1024 * 1024;

/** The `stage` of the progress the agent sends while it sends the files (the Go agent uses the same text): the page shows the item as sending, not converting. */
export const RIP_UPLOAD_STAGE = "Sending to VID";

/** The MP4 of an item, or one of its WebVTT files. */
export type RipUploadKind = "mp4" | "subtitle";

/**
 * Starts an upload of the agent, or finds the one that was stopped: the same job, title, kind and suffix always give the same upload. The
 * agent sends the SHA-256 of the whole file; VID checks it when the last byte is in.
 */
export type RipUploadRequest = {
    job: string;
    title: number;
    kind: RipUploadKind;
    /** The end of the file name for a subtitle, after the base name of the MP4, as in the `convert` message. */
    suffix?: string;
    sizeBytes: number;
    /** SHA-256 of the file, 64 hex digits. */
    sha256: string;
};

/** Where an upload is: the next chunk starts at `offset`. `complete` means VID has all the bytes and they match the hash. */
export type RipUploadSession = {
    id: string;
    offset: number;
    complete: boolean;
};

export type RipUploadParams = {
    id: string;
};

/** The current build of the agent, which a running agent replaces itself with when `version` is not its own. */
export type AgentUpdate = {
    version: string;
    /** SHA-256 of the program file, in hex. */
    sha256: string;
    sizeBytes: number;
};

/** Prefix of what the agent signs, so a signature made for another purpose never passes. */
export const AGENT_AUTH_CONTEXT = "vid-agent-auth\n";
/** Where the agent endpoints live. They are not under `/api` and `/ws-api`, as the proxy that exposes VID to the internet only passes those on. */
export const AGENT_API_PATH = "/agent-api";
export const AGENT_WS_PATH = "/agent-ws";

export type RipItemParams = {
    /** The `id` of the job. */
    job: string;
    /** The title number of the item. */
    title: number;
};

export type RipItemEditionParams = RipItemParams & {
    /** The label of the new edition, e.g. `Director's Cut`. */
    edition: string;
};

export type RipJobParams = {
    /** The `id` of the job. */
    job: string;
};

/**
 * Why VID refused a request of the rip page, sent as `params.reason` of the error. The wording is the page's (vid-ui `api/errorText.ts`), the code
 * is `INVALID_STATE`, `NOT_READY` (the agent or the disc is not there) or `ALREADY_EXISTS` (`pending`, with the file as `params.name`).
 */
export type RipRefusal =
    | "revoked"
    | "notRevoked"
    | "driveNotReady"
    | "scanning"
    | "notScanned"
    | "noPlan"
    | "planIncomplete"
    | "ripNotReady"
    | "agentOffline"
    | "notRipping"
    | "ripping"
    | "pending"
    | "noItem"
    | "notReconvertable"
    | "notStoppable"
    | "nothingToRetry"
    | "discMissing"
    | "notDiscardable"
    | "notReplaceable"
    | "notEditable"
    | "noEditionLabel"
    | "noMediaFolder";
