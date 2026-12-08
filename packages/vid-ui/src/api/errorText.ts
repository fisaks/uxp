import { ErrorCodeMessageMap, mapApiErrorsToMessageString } from "@uxp/ui-lib";
import { RipRefusal, SubtitleRefusal } from "@vid/common";

/** What the rip page says when VID refuses a request, by the `reason` it sends (`params.name` is the file of `pending`). */
const RIP_REFUSALS: Record<RipRefusal, string | ((name: string | number | undefined) => string)> = {
    revoked: "The agent is revoked already.",
    notRevoked: "Only a revoked agent can be removed.",
    driveNotReady: "The agent is offline or the drive has no disc.",
    scanning: "The disc is being scanned already.",
    notScanned: "The disc has not been scanned.",
    noPlan: "There is no such plan or title.",
    planIncomplete: "Every selected title needs an episode (a film with several titles: an edition for each) before the plan can be confirmed.",
    ripNotReady: "The agent is offline, or the disc has no confirmed plan.",
    agentOffline: "The agent is offline.",
    notRipping: "The disc is not being ripped.",
    ripping: "The disc is being ripped. Stop it first.",
    pending: (name) => `${name ?? "A title"} is on its way to the library already. Retry or discard it first, or untick that title.`,
    noItem: "That title is not waiting for its file.",
    notStoppable: "Only a conversion that is running can be stopped.",
    notReconvertable: "Only an item whose MKV is on the agent and that is not being converted can be converted again.",
    nothingToRetry: "There is nothing to try again in this job.",
    discMissing: "Put the disc back in the drive it was ripped in.",
    notReplaceable: "Only a title that failed because the library has its file, and whose new file still exists, can replace it.",
    notEditable: "Only a film that failed because the library has its file, and whose new file still exists, can be added as an edition.",
    noEditionLabel: "An edition needs a label.",
    noMediaFolder: "There is no media folder to put the file in.",
    notDiscardable: "Only a title that is done, failed, stopped or waiting can be discarded.",
};

const SUBTITLE_REFUSALS: Record<SubtitleRefusal, string> = {
    notConfigured: "There is no OpenSubtitles account set up.",
    noTmdbMatch: "Pick a TMDB entry first: the subtitles are searched with it.",
    alreadyHas: "It has that subtitle already.",
    alreadyQueued: "That subtitle is queued already.",
    unknownLanguage: "That language is not known.",
    noSubtitle: "The film has no subtitle in that language.",
    badRetime: "The two lines do not give a believable change of speed. Pick lines at least a minute apart, and check that both are marked.",
    badEdit: "A line cannot be left without text.",
    notDownloaded: "Only a subtitle that was downloaded can be removed.",
    notRetryable: "Only a download that failed, was not found or needs attention can be tried again.",
};

/** The text of a refusal of the rip page, or the fallback when the reason is not one of them. */
const refusalText = (params: Record<string, string | number> | undefined, fallback: string): string => {
    const text =
        params?.reason === undefined ? undefined : (RIP_REFUSALS[params.reason as RipRefusal] ?? SUBTITLE_REFUSALS[params.reason as SubtitleRefusal]);
    return typeof text === "function" ? text(params?.name) : (text ?? fallback);
};

/** The wording of the errors VID answers with. What the BFF sends in `params` makes the text say what it is about. */
const VID_ERROR_MESSAGES: ErrorCodeMessageMap = {
    NOT_FOUND: (params) => (params?.resource ? `There is no such ${params.resource}.` : "It could not be found."),
    ALREADY_EXISTS: (params) => refusalText(params, params?.name ? `“${params.name}” already exists.` : "That already exists."),
    CONFLICT: (params) => (params?.resource ? `That cannot be done while the ${params.resource} plays.` : "That cannot be done right now."),
    UNREACHABLE: (params) => (params?.resource ? `The ${params.resource} could not be reached.` : "It could not be reached."),
    INVALID_STATE: (params) => refusalText(params, "That cannot be done right now."),
    NOT_READY: (params) => refusalText(params, "That cannot be done right now."),
    INVALID_FILE_TYPE: "That is not a video that can be used.",
    SYSTEM_BUSY: "Too many uploads at once. Try again when one is done.",
    DISCONNECTED: "The connection broke. Resume when it is back.",
    TIMEOUT: "The connection broke. Resume when it is back.",
    FORBIDDEN: "That clip cannot be deleted.",
};

/** The text for an error the BFF answered with. */
export const errorText = (error: unknown): string => mapApiErrorsToMessageString(error, VID_ERROR_MESSAGES);

/** The text for what a query rejected with: an RTK Query rejection holds the error of the base query in `error`. */
export const rejectionText = (rejected: unknown): string =>
    errorText(typeof rejected === "object" && rejected !== null && "error" in rejected ? rejected.error : rejected);
