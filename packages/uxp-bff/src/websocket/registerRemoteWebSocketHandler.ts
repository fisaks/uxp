import { ACCESS_TOKEN, AppLogger, createErrorMessageResponse, Token } from "@uxp/bff-common";
import { buildPath, ErrorCodes, ErrorDetail, GenericWebSocketResponse } from "@uxp/common";
import { FastifyInstance, FastifyRequest } from "fastify";
import { DataSource } from "typeorm";
import { RawData, WebSocket } from "ws";
import { AppEntity } from "../db/entities/AppEntity";

const MAX_CONNECT_ATTEMPTS = 3;
const MAX_RECONNECT_ATTEMPTS = 5;

const RETRY_DELAY = 3000;

// Frames the browser sends while the upstream is not connected are queued, up to these limits.
const MAX_QUEUED_FRAMES = 1000;
const MAX_QUEUED_BYTES = 1024 * 1024;
const CLOSE_TRY_AGAIN_LATER = 1013;
// Custom close code: the access token the upstream connection was opened with has expired. The browser
// reconnects on any non-1000 code and refreshes its token first, so the new connection is authenticated.
const CLOSE_TOKEN_EXPIRED = 4001;

type QueuedFrame = { data: RawData | string; isBinary: boolean; size: number };

const rawDataSize = (data: RawData): number => {
    if (Array.isArray(data)) return data.reduce((sum, b) => sum + b.length, 0);
    return data.byteLength;
};

/**
 * Listens to the browser socket from the moment the route starts, so frames sent while the
 * upstream is being looked up, authenticated, connected or reconnected are not lost.
 */
const createClientChannel = (clientSocket: WebSocket) => {
    let upstream: WebSocket | undefined;
    let closed = false;
    const queue: QueuedFrame[] = [];
    let queuedBytes = 0;

    const sendFrame = (target: WebSocket, frame: QueuedFrame) => target.send(frame.data, { binary: frame.isBinary });

    clientSocket.on("message", (data: RawData, isBinary: boolean) => {
        const frame: QueuedFrame = { data: isBinary ? data : data.toString(), isBinary, size: rawDataSize(data) };
        if (upstream && upstream.readyState === WebSocket.OPEN && queue.length === 0) {
            sendFrame(upstream, frame);
            return;
        }
        if (queue.length >= MAX_QUEUED_FRAMES || queuedBytes + frame.size > MAX_QUEUED_BYTES) {
            queue.length = 0;
            queuedBytes = 0;
            clientSocket.close(CLOSE_TRY_AGAIN_LATER, "Too many queued messages");
            return;
        }
        queue.push(frame);
        queuedBytes += frame.size;
    });
    clientSocket.once("close", () => {
        closed = true;
        queue.length = 0;
        queuedBytes = 0;
    });

    return {
        isClosed: () => closed,
        /** Forward everything queued so far to the (new) upstream, then forward live frames. */
        attach: (socket: WebSocket) => {
            upstream = socket;
            while (queue.length > 0 && socket.readyState === WebSocket.OPEN) {
                const frame = queue.shift()!;
                queuedBytes -= frame.size;
                sendFrame(socket, frame);
            }
        },
        /** Upstream lost: queue frames until the next attach. */
        detach: () => {
            upstream = undefined;
        },
    };
};

type ClientChannel = ReturnType<typeof createClientChannel>;

const activeSessions = new Map<string, Set<WebSocket>>();

export function registerRemoteWebSocketHandler({ fastify: app, dataSource }: { fastify: FastifyInstance; dataSource: DataSource }) {
    app.register(async function (fastify) {
        fastify.get("/ws-api/:appid", { websocket: true }, async (clientSocket, request) => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const appId = (request.params as any)?.appid;
            const channel = createClientChannel(clientSocket);
            const app = await getRemoteApp(dataSource, appId);

            if (!app) {
                return sendErrorAndClose(clientSocket, request, `uxp/remote_action`,
                    {
                        code: ErrorCodes.NOT_FOUND,
                        message: `Remote app ${appId} not found`
                    }
                );
            }

            let user: Token | undefined;

            // Authentication Check
            if (request.cookies[ACCESS_TOKEN]) {
                try {
                    await request.jwtVerify();
                    user = request.user as Token;
                } catch (err) {
                    AppLogger.warn(request, { message: "Failed to verify WebSocket token", error: err });
                }
            }

            if (!user && !app.config.wsPublic) {
                return sendErrorAndClose(clientSocket, request, `uxp/remote_action`,
                    {
                        code: ErrorCodes.UNAUTHORIZED,
                        message: `Unauthorized access`,
                    }
                );

            }

            const remoteSocket = await connectToRemoteApp(request, app, MAX_CONNECT_ATTEMPTS, channel.isClosed);
            if (channel.isClosed()) {
                remoteSocket?.close();
                return;
            }
            if (!remoteSocket) {
                return sendErrorAndClose(clientSocket, request, `uxp/remote_connection`,
                    {
                        code: ErrorCodes.INTERNAL_SERVER_ERROR,
                        message: `Failed to connect to remote app ${app.name || "unknown"} WebSocket`,
                    }
                );
            }
            if (user?.sessionId) {
                if (!activeSessions.has(user.sessionId)) {
                    activeSessions.set(user.sessionId, new Set());
                }
                activeSessions.get(user.sessionId)!.add(clientSocket);
            }

            return setupWebSocketProxy(clientSocket, remoteSocket, request, app, channel);
        });
    });
}

export const closeAllActiveWebSockets = (sessionId: string) => {
    const sockets = activeSessions.get(sessionId);
    if (!sockets || sockets.size === 0) return;

    const socketsToClose = [...sockets];
    socketsToClose.forEach(socket => {
        closeSocket(socket);
    });
    activeSessions.delete(sessionId);
}

const getRemoteApp = async (dataSource: DataSource, appid: string) => {
    if (!appid) return null;
    return dataSource.getRepository(AppEntity).findOneBy({ name: appid });
};

const getClientIp = (request: FastifyRequest) => {
    const realIp = request.ip || "";
    const existingForwardedFor = request.headers["x-forwarded-for"];
    return existingForwardedFor
        ? `${existingForwardedFor}, ${realIp}`  // Append real IP to existing list
        : realIp
}

const sendErrorAndClose = (socket: WebSocket, request: FastifyRequest, action: string, errorDetail: ErrorDetail) => {
    if (socket.readyState === WebSocket.OPEN) {
        socket.send(
            createErrorMessageResponse(request, action, errorDetail, undefined)
        );
    }
    closeSocket(socket);
};


const connectToRemoteApp = async (request: FastifyRequest, app: AppEntity, maxRetries = MAX_CONNECT_ATTEMPTS, isAborted: () => boolean = () => false): Promise<WebSocket | null> => {
    const wsurl = buildPath(app.baseUrl, app.config.contextPath, app.config.wsPath ?? "/ws-api");
    let attempt = 0;
    const name = app.name || "unknown";
    while (attempt < maxRetries && !isAborted()) {

        AppLogger.info(request, { message: `Connecting to remote app ${name} WebSocket: ${wsurl}` });

        const ws = new WebSocket(wsurl, {
            headers: {
                cookie: request.headers.cookie,
                "user-agent": request.headers["user-agent"],
                "x-forwarded-for": getClientIp(request)
            }
        });
        try {
            const connectedSocket = await new Promise<WebSocket>((resolve, reject) => {
                const onError = (error: Error) => {
                    AppLogger.error(request, { message: `Remote app ${name} WebSocket connection error`, error });
                    ws.off("open", onOpen);
                    ws.off("close", onClose);
                    ws.close();
                    reject(null);
                }
                const onClose = () => {
                    AppLogger.warn(request, { message: `Remote app ${name} WebSocket closed during connection attempt` });
                    ws.off("error", onError);
                    ws.off("open", onOpen);
                    reject(null);
                }
                const onOpen = () => {
                    AppLogger.info(request, { message: `Connected to remote app ${name} WebSocket: ${wsurl}` });
                    ws.off("error", onError);
                    ws.off("close", onClose);
                    resolve(ws);
                }
                ws.once("open", onOpen);

                ws.once("error", onError);

                ws.once("close", onClose);
            });
            if (isAborted()) {
                connectedSocket.close();
                return null;
            }
            return connectedSocket;
        } catch (error) {
            AppLogger.error(request, { message: `WebSocket connection to remote app ${name} attempt ${attempt + 1} failed`, error });
        }

        attempt++;
        if (attempt < maxRetries) {
            AppLogger.warn(request, { message: `Retrying WebSocket connection to remote app ${name} ... (${attempt}/${maxRetries})` });
            await new Promise((res) => setTimeout(res, RETRY_DELAY)); // Wait before retrying
        }
    }

    AppLogger.error(request, { message: `Max WebSocket connection attempts reached for remote app ${name}` });
    return null;
};


const createMessageForwarding = (targetSocket: WebSocket) => {
    return (message: RawData, isBinary: boolean) => {
        if (targetSocket.readyState === WebSocket.OPEN) {
            targetSocket.send(isBinary ? message : message.toString());
        }
    };
};
// removeAllListeners() also drops the "error" listener, and a closing socket can still emit errors
// (e.g. a malformed frame during a dev-server restart). Without a listener that crashes the process.
const detachListeners = (socket: WebSocket) => {
    socket.removeAllListeners();
    socket.on("error", () => { /* ignore errors from a socket we are done with */ });
};

const closeSocket = (socket: WebSocket) => {
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close();
    }
}

/** The upstream reconnect replays the cookie from the original upgrade, so it is only usable until that token expires. */
const isTokenExpired = (request: FastifyRequest): boolean => {
    const exp = (request.user as (Token & { exp?: number }) | undefined)?.exp;
    return typeof exp === "number" && exp * 1000 <= Date.now();
};

async function reconnectRemoteSocket(request: FastifyRequest, app: AppEntity, clientSocket: WebSocket, maxRetries = MAX_RECONNECT_ATTEMPTS) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        if (clientSocket.readyState !== WebSocket.OPEN) {
            AppLogger.warn(request, { message: `Client socket also closed stopping reconnection attemtps` });
            break;
        }
        if (isTokenExpired(request)) {
            AppLogger.info(request, { message: `Access token expired, closing client so it reconnects with a fresh token` });
            clientSocket.close(CLOSE_TOKEN_EXPIRED, "Access token expired");
            return null;
        }
        AppLogger.warn(request, { message: `Reconnecting to remote WebSocket (attempt ${attempt}/${maxRetries})` });
        const newSocket = await connectToRemoteApp(request, app, 1, () => clientSocket.readyState !== WebSocket.OPEN);

        if (newSocket) return newSocket;

        await new Promise((res) => setTimeout(res, RETRY_DELAY * attempt));
    }

    AppLogger.error(request, { message: "Failed to reconnect to remote WebSocket after multiple attempts" });
    closeSocket(clientSocket);
    return null;
}
const removeSocketFromActiveSessions = (request: FastifyRequest, clientSocket: WebSocket) => {
    const user = request.user as Token | undefined;
    if (user?.sessionId) {
        const sessionId = user.sessionId;
        activeSessions.get(sessionId)?.delete(clientSocket);
        if (activeSessions.get(sessionId)?.size === 0) {
            activeSessions.delete(sessionId);
        }
    }
}

const setupPingPong = (socket: WebSocket, request: FastifyRequest, socketType: "client" | "remote", appName: string) => {
    const PONG_TIMEOUT = 10000; // Wait max 10s for pong response
    let pongReceived = true;
    let pongTimeout: NodeJS.Timeout | undefined = undefined;

    const clearPong = () => {
        clearTimeout(pongTimeout);
        pongTimeout = undefined;
    }

    const ping = () => {
        if (socket.readyState === WebSocket.OPEN) {
            pongReceived = false;
            AppLogger.trace(request, { message: `Sending ping to ${socketType} WebSocket for ${appName}` });
            socket.ping();
            pongTimeout = setTimeout(() => {
                if (!pongReceived) {
                    AppLogger.warn(request, { message: `WebSocket ${socketType} unresponsive for ${appName}, closing connection` });
                    closeSocket(socket);
                }
            }, PONG_TIMEOUT);
        }
    }
    socket.on("pong", () => {
        AppLogger.trace(request, { message: `Received pong from ${socketType} WebSocket for ${appName}` });
        pongReceived = true;
        clearPong();
    });

    return {
        socket,
        ping,
        clearPong
    };

}
const CLIENT = 0, REMOTE = 1;

function setupWebSocketProxy(clientSocket: WebSocket, remoteSocket: WebSocket, request: FastifyRequest, app: AppEntity, channel: ClientChannel) {
    const PING_INTERVAL = 30000; // Ping every 30 seconds
    const sockets = [setupPingPong(clientSocket, request, "client", app.name!), setupPingPong(remoteSocket, request, "remote", app.name!)];

    const messageHandlers = {
        remoteToClient: createMessageForwarding(sockets[CLIENT].socket),
    };

    const sendPing = () => {
        sockets.forEach(socket => socket.ping());
    };

    const pingInterval = setInterval(sendPing, PING_INTERVAL);

    const stopMessageForwarding = () => {
        const [, remote] = sockets;
        AppLogger.debug(request, { message: `Stopping message forwarding for remote app ${app.name}` });
        channel.detach();
        remote.socket.off("message", messageHandlers.remoteToClient);
    }
    const startMessageForwarding = () => {
        AppLogger.debug(request, { message: `Starting message forwarding for remote app ${app.name}` });
        const [, remote] = sockets;
        remote.socket.on("message", messageHandlers.remoteToClient);
        channel.attach(remote.socket);
    }
    const onRemoteError = (error: Error) => {
        AppLogger.error(request, { message: `Remote WebSocket error for remote app ${app.name}`, error });
        if (isFatalWebSocketError(error)) {
            closeSockets();
        }
    }
    const onClientError = (error: Error) => {
        AppLogger.error(request, { message: `Client WebSocket error for remote app ${app.name}`, error });
        if (isFatalWebSocketError(error)) {
            closeSockets();
        }
    }

    function closeSockets() {
        AppLogger.debug(request, { message: `Closing WebSocket connections for remote app ${app.name}` });
        clearInterval(pingInterval);
        sockets[CLIENT] && removeSocketFromActiveSessions(request, sockets[CLIENT].socket);
        sockets.forEach(socket => {
            socket.clearPong();
            detachListeners(socket.socket);
            closeSocket(socket.socket);
        });

        sockets.length = 0;
    }
    const remoteClose = async () => {
        AppLogger.warn(request, { message: `Remote WebSocket closed for remote app ${app.name}, attempting reconnection` });
        const [client, remote] = sockets;
        remote.clearPong();
        stopMessageForwarding();

        if (client.socket.readyState === WebSocket.OPEN) {

            client.socket.send(
                createErrorMessageResponse(request, "uxp/remote_connection", {
                    code: ErrorCodes.DISCONNECTED,
                    message: `Remote WebSocket closed for remote app ${app.name}`,
                }, undefined)
            );

            const newRemoteSocket = await reconnectRemoteSocket(request, app, client.socket);
            if (!newRemoteSocket) {
                closeSockets();
                return;
            }
            client.socket.send(
                JSON.stringify({
                    success: true,
                    action: "uxp/remote_connection",
                }));
            if (client.socket.readyState !== WebSocket.OPEN) {
                newRemoteSocket.close();
                closeSockets();
                return;
            }
            detachListeners(sockets[REMOTE].socket);
            const newRemote = setupPingPong(newRemoteSocket, request, "remote", app.name!);
            newRemote.socket.on("error", onRemoteError);
            sockets[REMOTE] = newRemote;
            messageHandlers.remoteToClient = createMessageForwarding(client.socket);
            newRemote.socket.on("close", remoteClose);
            startMessageForwarding();
        } else {
            closeSockets();
        }

    }

    sockets[CLIENT].socket.on("close", closeSockets);
    sockets[REMOTE].socket.on("close", remoteClose)

    sockets[CLIENT].socket.on("error", onClientError);
    sockets[REMOTE].socket.on("error", onRemoteError);
    startMessageForwarding();

}

function isFatalWebSocketError(error: any): boolean {
    if (!error || !error.message) return false;
    const fatalErrors = ["ECONNRESET", "EPIPE", "ECONNREFUSED", "Network is down", "TLS handshake failed"];
    return fatalErrors.some((fatalError) => error.message.includes(fatalError));
}
