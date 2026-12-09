import { configureStore } from "@reduxjs/toolkit";
import { remoteAppReducer } from "@uxp/ui-lib";
import { createLogger } from "redux-logger";
import { browserPlayerReducer } from "../features/browser-player/browserPlayerSlice";
import { castReducer } from "../features/cast/castSlice";
import { movieCopyReducer } from "../features/movie/movieCopySlice";
import { libraryReducer } from "../features/library/librarySlice";
import { chromecastReducer } from "../features/chromecast/chromecastSlice";
import { saveErrorReducer } from "../features/home-video/saveErrorSlice";
import { subtitleReducer } from "../features/subtitle/subtitleSlice";
import { ripReducer } from "../features/rip/ripSlice";
import { uploadReducer } from "../features/upload/uploadSlice";
import { vidApi } from "./vidApi";

export const createStore = () => {
    const logger = createLogger({
        predicate: () => process.env.NODE_ENV === "development",
        collapsed: true,
    });

    return configureStore({
        reducer: {
            remoteApp: remoteAppReducer,
            [vidApi.reducerPath]: vidApi.reducer,
            cast: castReducer,
            browserPlayer: browserPlayerReducer,
            chromecast: chromecastReducer,
            library: libraryReducer,
            movieCopy: movieCopyReducer,
            saveError: saveErrorReducer,
            upload: uploadReducer,
            rip: ripReducer,
            subtitle: subtitleReducer,
        },
        devTools: process.env.NODE_ENV === "development",
        middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(vidApi.middleware, logger),
    });
};

export type AppStore = ReturnType<typeof createStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
