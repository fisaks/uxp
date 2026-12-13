import "./env";
import fastifyCookie from "@fastify/cookie";
import fastifyWebsocket from "@fastify/websocket";
import { AppLogger, createLogStream, errorHandler, HandlerRegistry, jwtPlugin, lokiLogin, onShutdown, registerLocalWebSocketHandlers, registerRoutes } from "@uxp/bff-common";
import Fastify, { LogController } from "fastify";
import path from "path";
import { chromecastService } from "./chromecast/chromecast.service";
import { audiobookService, libraryService } from "./library/library.service";
import { bookProgressStore } from "./player/book-progress";
import { userBookProgressStore } from "./player/user-book-progress";
import { trackGainStore } from "./player/track-gain";
import { playerService } from "./player/player.service";
import { spotifyCatalog } from "./player/spotify-catalog";
import { historyService } from "./history/history.service";
import { searchIndexer } from "./search/search-indexer";
import { playlistService } from "./playlists/playlist.service";
import { AudioServerWebSocketManager } from "./ws/AudioServerWebSocketManager";

// The request lines of Fastify (two per request, and a browser asks for many covers) are only logged when debugging.
const debugging = process.env.LOG_LEVEL === "debug";
const fastify = Fastify({
    logController: new LogController({ disableRequestLogging: !debugging }),
    logger: { enabled: true, level: process.env.LOG_LEVEL ?? "info", stream: createLogStream("aud-bff", process.env.AUD_LOKI_URL || undefined, lokiLogin(process.env.AUD_LOKI_USER, process.env.AUD_LOKI_PASSWORD)) },
});
AppLogger.initialize(fastify.log);
fastify.setErrorHandler(errorHandler);
fastify.register(fastifyWebsocket);
fastify.register(fastifyCookie);
fastify.register(jwtPlugin);

HandlerRegistry.discoverHandlers([path.join(__dirname, "./controllers"), path.join(__dirname, "./handlers")]);

registerRoutes({ fastify, controllers: Array.from(HandlerRegistry.getRestHandlers()) });

registerLocalWebSocketHandlers({
    fastify,
    handlers: Array.from(HandlerRegistry.getWsHandlers()),
    wsManager: AudioServerWebSocketManager.getInstance(),
});

const port = 3041;

// Changes to the Spotify cache wait a while to be written, a stop of the service writes them.
onShutdown(() => spotifyCatalog.cache.flush());

// The playlists and the history are read before the first request, so that none is answered with an empty list.
void Promise.all([playlistService.load(), historyService.load(), bookProgressStore.load(), userBookProgressStore.load(), trackGainStore.load(), spotifyCatalog.cache.load()]).then(() =>
    fastify.listen({ port, host: "0.0.0.0" }, (err, address) => {
        if (err) throw err;
        console.log(`AUD BFF is running at address ${address}`);
        chromecastService.start();
        // The queue of before the restart is brought back once the libraries, whose ids it uses, have been read.
        void Promise.all([libraryService.start(), audiobookService.start()]).then(() => {
            void playerService.restore();
            // Not waited for: the history shows a name until its Spotify tracks are known.
            void spotifyCatalog.resolve(historyService.spotifyIds());
            // The libraries are read, so what the indexes are filled with is there.
            void searchIndexer.start();
        });
    })
);
