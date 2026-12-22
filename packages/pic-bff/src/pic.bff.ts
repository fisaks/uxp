import "./env";
import fastifyCookie from "@fastify/cookie";
import fastifyWebsocket from "@fastify/websocket";
import { AppLogger, connectDatabase, createLogStream, errorHandler, HandlerRegistry, jwtPlugin, lokiLogin, onShutdown, registerLocalWebSocketHandlers, registerRoutes } from "@uxp/bff-common";
import Fastify from "fastify";
import path from "path";
import { flashbackRenderService } from "./flashback/flashback-render.service";
import { musicService } from "./flashback/music/music.service";
import { castSlideshowService } from "./cast/cast-slideshow.service";
import { AppDataSource } from "./db/typeorm.config";
import { photoSearch } from "./library/photo-search";
import { photoService } from "./library/photo.service";
import { trashService } from "./library/trash.service";
import { PicServerWebSocketManager } from "./ws/PicServerWebSocketManager";

const fastify = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info", stream: createLogStream("pic-bff", process.env.PIC_LOKI_URL || undefined, lokiLogin(process.env.PIC_LOKI_USER, process.env.PIC_LOKI_PASSWORD)) },
});
AppLogger.initialize(fastify.log);
fastify.setErrorHandler(errorHandler);
fastify.register(fastifyWebsocket);
fastify.register(fastifyCookie);
fastify.register(jwtPlugin);

HandlerRegistry.discoverHandlers([path.join(__dirname, "./controllers"), path.join(__dirname, "./handlers")]);

registerRoutes({ fastify, dataSource: AppDataSource, controllers: Array.from(HandlerRegistry.getRestHandlers()) });

registerLocalWebSocketHandlers({
    fastify,
    dataSource: AppDataSource,
    handlers: Array.from(HandlerRegistry.getWsHandlers()),
    wsManager: PicServerWebSocketManager.getInstance(),
});

onShutdown(async () => {
    castSlideshowService.stopAll();
    flashbackRenderService.stop();
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
});

const port = 3061;

connectDatabase(AppDataSource)
    .then(async () => {
        console.log(`Database connected to ${process.env.MYSQL_PIC_DATABASE} at ${process.env.DATABASE_HOST}:${process.env.DATABASE_PORT}`);
        void photoSearch.start().then(() => photoSearch.reindex());
        trashService.startDailyPurge();
        // Unused cached images: a minute after the start (a render in flight is safe, young files are skipped) and then every day.
        const sweep = () => photoService.sweepCache().catch((error) => AppLogger.error(undefined, { message: "[Cache] The sweep failed", error }));
        setTimeout(sweep, 90 * 1000).unref();
        setInterval(sweep, 24 * 60 * 60 * 1000).unref();
        castSlideshowService.start();
        flashbackRenderService.sweep().catch((error) => AppLogger.error(undefined, { message: "[Flashback] The clean-up of old renders failed", error }));
        await musicService.loadExtensions(); // never throws: a broken extension is logged and skipped
        fastify.listen({ port, host: "0.0.0.0" }, (err, address) => {
            if (err) throw err;
            console.log(`PIC BFF is running at address ${address}`);
        });
    })
    .catch((err: Error) => {
        console.error("Error during Data Source initialization, giving up", err);
        process.exit(1);
    });
