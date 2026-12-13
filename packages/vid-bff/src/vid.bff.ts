import "./env";
import fastifyCookie from "@fastify/cookie";
import fastifyWebsocket from "@fastify/websocket";
import {
    AppLogger,
    createLogStream,
    errorHandler,
    HandlerRegistry,
    jwtPlugin,
    lokiLogin,
    onShutdown,
    registerLocalWebSocketHandlers,
    registerRoutes,
} from "@uxp/bff-common";
import { UPLOAD_CHUNK_BYTES } from "@vid/common";
import Fastify from "fastify";
import path from "path";
import { agentService } from "./agent/agent.service";
import { registerAgentRoutes } from "./agent/agent.routes";
import { castGroupService } from "./cast/cast-group.service";
import { castService } from "./cast/cast.service";
import { homeVideoService } from "./home-video/home-video.service";
import { startAudioCacheCleanup } from "./movie/audio-remux";
import { movieService } from "./movie/movie.service";
import { resumeService } from "./resume/resume.service";
import { playlistService } from "./playlist/playlist.service";
import { subtitleDownloadService } from "./subtitle/subtitle-download.service";
import { uploadService } from "./upload/upload.service";
import { ripUploadService } from "./agent/rip-upload.service";
import { VideoServerWebSocketManager } from "./ws/VideoServerWebSocketManager";

const fastify = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info", stream: createLogStream("vid-bff", process.env.VID_LOKI_URL || undefined, lokiLogin(process.env.VID_LOKI_USER, process.env.VID_LOKI_PASSWORD)) },
});
AppLogger.initialize(fastify.log);
fastify.setErrorHandler(errorHandler);
fastify.register(fastifyWebsocket);
fastify.register(fastifyCookie);
fastify.register(jwtPlugin);
// An upload chunk is handed to the route as the raw stream, so it is written to the disk and not held in memory. Only this
// content type may be larger than the 1 MB that Fastify takes by default.
fastify.addContentTypeParser("application/octet-stream", { bodyLimit: UPLOAD_CHUNK_BYTES }, (_req, payload, done) => done(null, payload));

HandlerRegistry.discoverHandlers([path.join(__dirname, "./controllers"), path.join(__dirname, "./handlers")]);

registerRoutes({ fastify, controllers: Array.from(HandlerRegistry.getRestHandlers()) });

registerLocalWebSocketHandlers({
    fastify,
    handlers: Array.from(HandlerRegistry.getWsHandlers()),
    wsManager: VideoServerWebSocketManager.getInstance(),
});

registerAgentRoutes(fastify);

onShutdown(() => agentService.flush());
onShutdown(() => homeVideoService.flush());
onShutdown(() => movieService.flush());
onShutdown(() => playlistService.flush());
onShutdown(() => castGroupService.flush());
onShutdown(() => resumeService.flush());
onShutdown(() => subtitleDownloadService.flush());
onShutdown(async () => castService.stop());
void castService.start();
void homeVideoService.load();
void movieService.load();
startAudioCacheCleanup();
void playlistService.load();
void uploadService.start();
void ripUploadService.start().catch((error) => AppLogger.warn(undefined, { message: "[RipUpload] Could not start", error }));
void castGroupService.load();
void resumeService.load();
void agentService.load();
void subtitleDownloadService.load();

const port = 3051;

fastify.listen({ port, host: "0.0.0.0" }, (err, address) => {
    if (err) throw err;
    console.log(`VID BFF is running at address ${address}`);
});
