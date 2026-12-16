import { AppLogger } from "@uxp/bff-common";
import {
    AGENT_API_PATH,
    AGENT_WS_PATH,
    AgentAuthMessage,
    AgentChallengeMessage,
    AgentDrive,
    AgentDrivesMessage,
    AgentItem,
    AgentInfo,
    AgentItemsMessage,
    AgentMakeMkvKeyMessage,
    AgentSpaceMessage,
    AgentUpdateStateMessage,
    AgentRegisterRequest,
    AgentRegisterResponse,
    AgentRegisterSchema,
    RipUploadChunkSchema,
    RipUploadParams,
    UploadChunkQuery,
    RipUploadRequest,
    RipUploadSchema,
    RipUploadSession,
    AgentConvertProgressMessage,
    AgentConvertResultMessage,
    AgentRipProgressMessage,
    AgentRipResultMessage,
    AgentRipTitleSavedMessage,
    AgentScanProgressMessage,
    AgentScanResultMessage,
    AgentTokenMessage,
    AgentUpdate,
    DiscStream,
    DiscTitle,
    ProbeResult,
} from "@vid/common";
import { randomBytes } from "crypto";
import { FastifyInstance, FastifyRequest } from "fastify";
import { Readable } from "stream";
import { WebSocket } from "ws";
import { AGENT_AUTH_TIMEOUT_MS, AGENT_PING_INTERVAL_MS, AGENT_TOKEN_REFRESH_MS, agentConfig } from "./agent.config";
import { agentService } from "./agent.service";
import { agentBuildFile, currentAgentBuild } from "./agent-update";
import { ripUploadService } from "./rip-upload.service";
import { AgentRecord } from "./agent-store";

const MAX_DRIVES = 16;
const MAX_TEXT_LENGTH = 256;

const isText = (value: unknown, required: boolean) => (value === undefined && !required) || (typeof value === "string" && value.length <= MAX_TEXT_LENGTH);

const isDriveId = (value: unknown) => typeof value === "string" && /^[A-Z]:$/.test(value);

/** The drives of a `drives` message, or undefined when it is not valid. Only what the UI shows is kept. */
const validDrives = (message: AgentDrivesMessage): AgentDrive[] | undefined => {
    if (!Array.isArray(message.drives) || message.drives.length > MAX_DRIVES) {
        return undefined;
    }
    const valid = message.drives.every((d) => isDriveId(d?.id) && typeof d.hasDisc === "boolean" && isText(d.label, false) && isText(d.title, false));
    return valid ? message.drives.map(({ id, hasDisc, label, title }) => ({ id, hasDisc, label, title })) : undefined;
};

const MAX_TITLES = 200;
const MAX_STREAMS = 64;
const STREAM_TYPES: DiscStream["type"][] = ["video", "audio", "subtitles", "other"];

const isCount = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0;

const isStream = (s: DiscStream) =>
    STREAM_TYPES.includes(s?.type) && isText(s.language, false) && isText(s.codec, false) && isText(s.size, false) && isText(s.frameRate, false) && (s.channels === undefined || isCount(s.channels));

const isTitle = (t: DiscTitle) =>
    isCount(t?.index) &&
    isCount(t.durationSeconds) &&
    isCount(t.sizeBytes) &&
    isCount(t.chapters) &&
    isText(t.name, false) &&
    isText(t.sourceFile, false) &&
    Array.isArray(t.streams) &&
    t.streams.length <= MAX_STREAMS &&
    t.streams.every(isStream);

/** True for a valid scan result. The scan of an unknown drive is dropped by the service. */
const isScanResult = ({ drive, error, disc }: AgentScanResultMessage) =>
    isDriveId(drive) &&
    isText(error, false) &&
    (disc === undefined || (isText(disc.discType, false) && isText(disc.name, false) && Array.isArray(disc.titles) && disc.titles.length <= MAX_TITLES && disc.titles.every(isTitle)));

const isScanProgress = ({ drive, percent, stage }: AgentScanProgressMessage) => isDriveId(drive) && isCount(percent) && isText(stage, false);

const isRipProgress = ({ drive, title, percent, stage }: AgentRipProgressMessage) =>
    isDriveId(drive) && isCount(title) && (percent === undefined || isCount(percent)) && isText(stage, false);

const isRipResult = ({ drive, files, error }: AgentRipResultMessage) =>
    isDriveId(drive) &&
    isText(error, false) &&
    (files === undefined || (Array.isArray(files) && files.length <= MAX_TITLES && files.every((f) => isCount(f?.title) && isCount(f.sizeBytes))));

const JOB_ID = /^[0-9a-f]{32}$/;
const isJob = (value: unknown) => typeof value === "string" && JOB_ID.test(value);
const MAX_PROBE_STREAMS = 128;

/** The probe has what the conversion rules read: its streams and the format. What else it holds is not looked at. */
const isProbe = (probe: AgentRipTitleSavedMessage["probe"]) =>
    Array.isArray(probe?.streams) &&
    probe.streams.length <= MAX_PROBE_STREAMS &&
    probe.streams.every((s) => isCount(s?.index) && typeof s.codec_type === "string") &&
    typeof probe.format === "object" &&
    probe.format !== null;

const isTitleSaved = ({ drive, job, title, sizeBytes, probe }: AgentRipTitleSavedMessage) =>
    isDriveId(drive) && isJob(job) && isCount(title) && isCount(sizeBytes) && isProbe(probe);

const ITEM_STATES: AgentItem["state"][] = ["ripping", "ripped", "converting", "converted", "failed"];
const MAX_ITEMS = 500;

const isItem = (item: AgentItem) =>
    isJob(item?.job) &&
    isCount(item.title) &&
    ITEM_STATES.includes(item.state) &&
    (item.sizeBytes === undefined || isCount(item.sizeBytes)) &&
    (item.outputBytes === undefined || isCount(item.outputBytes)) &&
    isText(item.error, false) &&
    (item.state !== "ripped" || isProbe(item.probe as ProbeResult));

const isSpace = ({ usedBytes, freeBytes }: AgentSpaceMessage) => isCount(usedBytes) && isCount(freeBytes);

const UPDATE_STATES: AgentUpdateStateMessage["state"][] = ["current", "waiting", "downloading", "failed"];

const isUpdateState = ({ state, error }: AgentUpdateStateMessage) => UPDATE_STATES.includes(state) && isText(error, false);

const isItems = ({ items }: AgentItemsMessage) => Array.isArray(items) && items.length <= MAX_ITEMS && items.every(isItem);

const isConvertProgress = ({ job, title, percent, stage, phase, phases, upload, speed }: AgentConvertProgressMessage) =>
    (speed === undefined || (typeof speed === "object" && speed !== null && isCount(speed.bytesPerSecond) && isCount(speed.remainingSeconds))) &&
    (upload === undefined || typeof upload === "boolean") &&
    isJob(job) &&
    isCount(title) &&
    isCount(percent) &&
    (stage === undefined || (typeof stage === "string" && stage.length <= 100)) &&
    (phase === undefined || (isCount(phase) && isCount(phases) && phase <= (phases as number)));

const isConvertResult = ({ job, title, error, outputBytes }: AgentConvertResultMessage) =>
    isJob(job) && isCount(title) && isText(error, false) && (outputBytes === undefined || isCount(outputBytes));

/** What an agent may send once it is authenticated. */
type AgentMessage =
    | AgentDrivesMessage
    | AgentItemsMessage
    | AgentSpaceMessage
    | AgentUpdateStateMessage
    | AgentScanProgressMessage
    | AgentScanResultMessage
    | AgentRipProgressMessage
    | AgentRipResultMessage
    | AgentRipTitleSavedMessage
    | AgentConvertProgressMessage
    | AgentConvertResultMessage;

/** The longest error text kept. A longer one is cut: an error is for the user to read, and a message must not be lost because its error is long. */
const clipErrors = (message: AgentMessage) => {
    const clip = (holder: { error?: unknown }) => {
        if (typeof holder.error === "string" && holder.error.length > MAX_TEXT_LENGTH) {
            holder.error = `${holder.error.slice(0, MAX_TEXT_LENGTH - 1)}…`;
        }
    };
    clip(message as { error?: unknown });
    const items = (message as { items?: unknown }).items;
    if (Array.isArray(items)) {
        items.forEach((item) => item && typeof item === "object" && clip(item));
    }
};

const dropped = (agent: AgentRecord, type: string) => AppLogger.warn(undefined, { message: `Dropped an invalid "${type}" message from agent ${agent.id}` });

/** Hands a message of the agent to the service, or drops it when it is not JSON, of an unknown type, or not valid. */
const handleAgentMessage = (agent: AgentRecord, data: string) => {
    let message: AgentMessage;
    try {
        message = JSON.parse(data) as AgentMessage;
    } catch {
        return;
    }
    if (message && typeof message === "object") {
        clipErrors(message);
    }
    switch (message?.type) {
        case "drives": {
            const drives = validDrives(message);
            if (drives) {
                agentService.setDrives(agent, drives);
            } else {
                dropped(agent, message.type);
            }
            break;
        }
        case "items":
            if (isItems(message)) {
                agentService.setItems(agent, message.items);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "space":
            if (isSpace(message)) {
                agentService.setSpace(agent, message.usedBytes, message.freeBytes);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "update_state":
            if (isUpdateState(message)) {
                agentService.setUpdateState(agent, message);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "scan_progress":
            if (isScanProgress(message)) {
                agentService.setScanProgress(agent, message.drive, message.percent, message.stage);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "scan_result":
            if (isScanResult(message)) {
                agentService.setScanResult(agent, message.drive, message.disc, message.error);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "rip_progress":
            if (isRipProgress(message)) {
                agentService.setRipProgress(agent, message.drive, message.title, message.percent, message.stage);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "rip_title_saved":
            if (isTitleSaved(message)) {
                agentService.setTitleSaved(agent, message);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "convert_progress":
            if (isConvertProgress(message)) {
                agentService.setConvertProgress(agent, message);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "convert_result":
            if (isConvertResult(message)) {
                agentService.setConvertResult(agent, message);
            } else {
                dropped(agent, message.type);
            }
            break;
        case "rip_result":
            if (isRipResult(message)) {
                agentService.setRipResult(agent, message.drive, message.files?.map(({ title, sizeBytes }) => ({ title, sizeBytes })), message.error);
            } else {
                dropped(agent, message.type);
            }
            break;
    }
};

/** Checks the answer to the challenge: the agent it is for, or why it is refused. */
const authenticateAgent = (data: string, nonce: Buffer): { agent: AgentRecord; version: string } | { reason: string } => {
    let message: AgentAuthMessage;
    try {
        message = JSON.parse(data) as AgentAuthMessage;
    } catch {
        return { reason: "not JSON" };
    }
    const agent = message.type === "auth" && typeof message.id === "string" ? agentService.findAccepted(message.id) : undefined;
    if (!agent || typeof message.signature !== "string" || !agentService.verifyChallenge(agent, nonce, message.signature)) {
        return { reason: "unknown agent or wrong signature" };
    }
    return { agent, version: String(message.version ?? "") };
};

const send = (socket: WebSocket, message: AgentChallengeMessage | AgentTokenMessage | AgentMakeMkvKeyMessage) => socket.send(JSON.stringify(message));

/** The agent talks to the server through the agent routes alone. They do not use the user login, and they are not under `/api`. */
export const registerAgentRoutes = (fastify: FastifyInstance) => {
    fastify.register(async (scope) => {
        // The agent has no cookie, so the routes of the users are not involved. Whoever can reach the port may register: a user accepts or not.
        scope.post(`${AGENT_API_PATH}/register`, { schema: AgentRegisterSchema }, async (req: FastifyRequest<{ Body: AgentRegisterRequest }>): Promise<AgentRegisterResponse> => {
            return agentService.register(req.body);
        });

        /** Who the token belongs to. The agent calls it to check that it is still linked. */
        scope.get(`${AGENT_API_PATH}/me`, async (req): Promise<AgentInfo> => {
            const agent = agentService.authenticate(req.headers.authorization);
            return { id: agent.id, name: agent.name, fingerprint: agent.fingerprint, status: agent.status, version: agent.version, online: true, lastSeen: agent.lastSeen, drives: [] };
        });

        /** The current build of the agent: an agent whose version differs fetches the file and replaces itself with it. */
        scope.get(`${AGENT_API_PATH}/update`, async (req): Promise<AgentUpdate> => {
            agentService.authenticate(req.headers.authorization);
            return currentAgentBuild();
        });

        scope.get(`${AGENT_API_PATH}/update/file`, async (req, reply) => {
            agentService.authenticate(req.headers.authorization);
            return reply.type("application/octet-stream").send(await agentBuildFile());
        });

        /** Starts the upload of a file of an item, or says where the stopped one is. The agent sends the subtitle files first and the MP4 last. */
        scope.post(`${AGENT_API_PATH}/uploads`, { schema: RipUploadSchema }, async (req: FastifyRequest<{ Body: RipUploadRequest }>): Promise<RipUploadSession> => {
            return ripUploadService.create(agentService.authenticate(req.headers.authorization), req.body);
        });

        /** One chunk, as the raw body (`application/octet-stream`), written at `offset`. */
        scope.put(
            `${AGENT_API_PATH}/uploads/:id`,
            { schema: RipUploadChunkSchema },
            async (req: FastifyRequest<{ Params: RipUploadParams; Querystring: UploadChunkQuery }>): Promise<RipUploadSession> => {
                return ripUploadService.append(agentService.authenticate(req.headers.authorization), req.params.id, req.query.offset, req.body as Readable);
            }
        );

        scope.get(AGENT_WS_PATH, { websocket: true }, (socket, request) => {
            const nonce = randomBytes(32);
            let agent: AgentRecord | undefined;
            let refreshTimer: NodeJS.Timeout | undefined;
            let pingTimer: NodeJS.Timeout | undefined;
            let pongTimer: NodeJS.Timeout | undefined;

            const reject = (reason: string) => {
                AppLogger.warn(request, { message: `Agent connection from ${request.ip} refused: ${reason}` });
                socket.close(4003, reason);
            };
            // An agent that does not answer the challenge in time is not an agent.
            const authTimer = setTimeout(() => reject("no answer to the challenge"), AGENT_AUTH_TIMEOUT_MS);

            send(socket, { type: "challenge", nonce: nonce.toString("base64") });

            socket.on("message", (data) => {
                if (agent) {
                    handleAgentMessage(agent, data.toString());
                    return;
                }
                clearTimeout(authTimer);
                const authenticated = authenticateAgent(data.toString(), nonce);
                if ("reason" in authenticated) {
                    return reject(authenticated.reason);
                }
                const candidate = authenticated.agent;
                agent = candidate;
                agentService.connected(candidate, socket, authenticated.version);

                const sendToken = () => {
                    // A revoked agent has its connection closed, so a token is never issued after that.
                    send(socket, { type: "token", ...agentService.issueToken(candidate) });
                };
                sendToken();
                refreshTimer = setInterval(sendToken, AGENT_TOKEN_REFRESH_MS);
                if (agentConfig.makeMkvKey) {
                    const keyMessage: AgentMakeMkvKeyMessage = { type: "makemkv_key", key: agentConfig.makeMkvKey };
                    send(socket, keyMessage);
                }

                // The server pings so that "online" is true only for a connection that is alive.
                pingTimer = setInterval(() => {
                    socket.ping();
                    pongTimer = setTimeout(() => socket.close(), AGENT_PING_INTERVAL_MS);
                }, AGENT_PING_INTERVAL_MS);
                socket.on("pong", () => clearTimeout(pongTimer));
            });

            socket.on("error", (error) => AppLogger.warn(request, { message: "Agent WebSocket error", error }));
            socket.on("close", () => {
                clearTimeout(authTimer);
                clearInterval(refreshTimer);
                clearInterval(pingTimer);
                clearTimeout(pongTimer);
                if (agent) {
                    agentService.disconnected(agent, socket);
                }
            });
        });
    });
};
