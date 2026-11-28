import { AppLogger } from "@uxp/bff-common";
import {
    AGENT_API_PATH,
    AGENT_WS_PATH,
    AgentAuthMessage,
    AgentChallengeMessage,
    AgentDrive,
    AgentDrivesMessage,
    AgentInfo,
    AgentRegisterRequest,
    AgentRegisterResponse,
    AgentRegisterSchema,
    AgentTokenMessage,
} from "@vid/common";
import { randomBytes } from "crypto";
import { FastifyInstance, FastifyRequest } from "fastify";
import { WebSocket } from "ws";
import { AGENT_AUTH_TIMEOUT_MS, AGENT_PING_INTERVAL_MS, AGENT_TOKEN_REFRESH_MS } from "./agent.config";
import { agentService } from "./agent.service";
import { AgentRecord } from "./agent-store";

const MAX_DRIVES = 16;
const MAX_TEXT_LENGTH = 256;

const isText = (value: unknown, required: boolean) => (value === undefined && !required) || (typeof value === "string" && value.length <= MAX_TEXT_LENGTH);

/** The drives of a `drives` message, or undefined for anything else. Only what the UI shows is kept. */
const parseDrives = (data: string): AgentDrive[] | undefined => {
    try {
        const message = JSON.parse(data) as AgentDrivesMessage;
        if (message.type !== "drives" || !Array.isArray(message.drives) || message.drives.length > MAX_DRIVES) {
            return undefined;
        }
        const valid = message.drives.every(
            (d) => typeof d?.id === "string" && /^[A-Z]:$/.test(d.id) && typeof d.hasDisc === "boolean" && isText(d.label, false) && isText(d.title, false)
        );
        return valid ? message.drives.map(({ id, hasDisc, label, title }) => ({ id, hasDisc, label, title })) : undefined;
    } catch {
        return undefined;
    }
};

const send = (socket: WebSocket, message: AgentChallengeMessage | AgentTokenMessage) => socket.send(JSON.stringify(message));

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
                    const drives = parseDrives(data.toString());
                    if (drives) {
                        agentService.setDrives(agent, drives);
                    }
                    return;
                }
                clearTimeout(authTimer);
                let message: AgentAuthMessage;
                try {
                    message = JSON.parse(data.toString()) as AgentAuthMessage;
                } catch {
                    return reject("not JSON");
                }
                const candidate = message.type === "auth" && typeof message.id === "string" ? agentService.findAccepted(message.id) : undefined;
                if (!candidate || typeof message.signature !== "string" || !agentService.verifyChallenge(candidate, nonce, message.signature)) {
                    return reject("unknown agent or wrong signature");
                }
                agent = candidate;
                agentService.connected(agent, socket, String(message.version ?? ""));

                const sendToken = () => {
                    // A revoked agent has its connection closed, so a token is never issued after that.
                    send(socket, { type: "token", ...agentService.issueToken(candidate) });
                };
                sendToken();
                refreshTimer = setInterval(sendToken, AGENT_TOKEN_REFRESH_MS);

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
