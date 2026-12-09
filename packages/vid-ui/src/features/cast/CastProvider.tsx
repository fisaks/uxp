import { BrowserWebSocketManager, WebSocketProvider } from "@uxp/ui-lib";
import { VideoAppActionPayloadRequestMap, VideoAppActionPayloadResponseMap } from "@vid/common";
import React, { useCallback, useMemo } from "react";
import {
    VideoAppBrowserWebSocketManager,
    VideoAppErrorHandler,
    VideoAppWebSocketResponseListener,
} from "../../app/VideoBrowserWebSocketManager";
import { vidApi } from "../../app/vidApi";
import { movieCopyJobsReceived, movieCopyReceived } from "../movie/movieCopySlice";
import { libraryReceived } from "../library/librarySlice";
import { BrowserPlayerListener } from "../browser-player/BrowserPlayerListener";
import { useAppDispatch } from "../../hooks";
import { chromecastsReceived } from "../chromecast/chromecastSlice";
import { homeVideoApi } from "../home-video/home-video.api";
import { agentsReceived } from "../rip/ripSlice";
import { subtitlesReceived } from "../subtitle/subtitleSlice";
import { LOCAL_ERROR_ACTIONS } from "../rip/useActionError";
import { saveFailed } from "../home-video/saveErrorSlice";
import { errorText } from "../../api/errorText";
import { serverStateReceived } from "../upload/uploadSlice";
import { resumeApi } from "../resume/resume.api";
import { castStateReceived } from "./castSlice";

const getPageWebSocket = () => VideoAppBrowserWebSocketManager.getInstance();

type CastProviderProps = {
    /** The connection to use: the one of the page (default) or the one of the System Center panel. */
    getWebSocket?: () => BrowserWebSocketManager<VideoAppActionPayloadRequestMap, VideoAppActionPayloadResponseMap>;
    children: React.ReactNode;
};

/** Keeps the cast state and the state of the Chromecasts in the store live: the BFF pushes it over the WebSocket, and tells the uploader when an upload is done. The state of the player tab is kept live too. */
export const CastProvider: React.FC<CastProviderProps> = ({ getWebSocket = getPageWebSocket, children }) => {
    const dispatch = useAppDispatch();
    const ws = useMemo(getWebSocket, [getWebSocket]);

    const listeners: VideoAppWebSocketResponseListener = useMemo(
        () => ({
            cast_subscribe: (message) => message.payload && dispatch(castStateReceived(message.payload)),
            cast_state: (message) => message.payload && dispatch(castStateReceived(message.payload)),
            chromecasts_subscribe: (message) => message.payload && dispatch(chromecastsReceived(message.payload)),
            chromecasts_state: (message) => message.payload && dispatch(chromecastsReceived(message.payload)),
            library_subscribe: (message) => message.payload && dispatch(libraryReceived(message.payload)),
            library_state: (message) => {
                if (!message.payload) return;
                dispatch(libraryReceived(message.payload));
                // What the scan found is in the lists.
                if (!message.payload.scanning) dispatch(vidApi.util.invalidateTags(["Movies", "Clips", "Labels"]));
            },
            movie_copies: (message) => message.payload?.forEach((copy) => dispatch(movieCopyReceived(copy))),
            movie_copy_jobs: (message) => message.payload && dispatch(movieCopyJobsReceived(message.payload)),
            movie_copy_state: (message) => message.payload && dispatch(movieCopyReceived(message.payload)),
            agents_subscribe: (message) => message.payload && dispatch(agentsReceived(message.payload)),
            agents_state: (message) => message.payload && dispatch(agentsReceived(message.payload)),
            // Someone's place was saved, maybe a device of this user: what can be continued is asked for again.
            resume_subscribe: () => undefined,
            resume_state: () => dispatch(resumeApi.util.invalidateTags(["Resume"])),
            subtitles_subscribe: (message) => message.payload && dispatch(subtitlesReceived(message.payload)),
            subtitles_state: (message) => message.payload && dispatch(subtitlesReceived(message.payload)),
            upload_state: (message) => {
                if (!message.payload) return;
                dispatch(serverStateReceived(message.payload));
                // The clip that was made is in the list of the clips.
                if (message.payload.state === "done") dispatch(homeVideoApi.util.invalidateTags(["Clips", "Labels"]));
            },
        }),
        [dispatch]
    );

    const onError: VideoAppErrorHandler = useCallback(
        ({ action, error, errorDetails }) => {
            console.error(`Error in WebSocket action ${action}`, error, errorDetails);
            // What the user asked of the rip page (ripping, retrying, discarding) says why it was refused; nothing else would show it.
            if (/^(disc|rip|agent)_/.test(action) && !LOCAL_ERROR_ACTIONS.includes(action)) {
                dispatch(saveFailed(errorText({ error })));
            }
            return true;
        },
        [dispatch]
    );

    // onConnect fires on the first connection and on every reconnect, and the server forgets subscriptions with the socket.
    const onConnect = useCallback(() => {
        // Delayed so the connection through the UXP proxy has settled (same as the AUD app).
        setTimeout(() => {
            ws.sendMessage({ action: "cast_subscribe", payload: {} });
            ws.sendMessage({ action: "chromecasts_subscribe", payload: {} });
            ws.sendMessage({ action: "library_subscribe", payload: {} });
            ws.sendMessage({ action: "agents_subscribe", payload: {} });
            ws.sendMessage({ action: "subtitles_subscribe", payload: {} });
            ws.sendMessage({ action: "resume_subscribe", payload: {} });
            ws.sendMessage({ action: "movie_copy_jobs", payload: {} });
        }, 500);
    }, [ws]);

    return (
        <WebSocketProvider wsInstance={ws} listeners={listeners} onError={onError} onConnect={onConnect}>
            <BrowserPlayerListener />
            {children}
        </WebSocketProvider>
    );
};
