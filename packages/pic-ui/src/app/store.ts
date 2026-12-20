import { configureStore } from "@reduxjs/toolkit";
import { remoteAppReducer } from "@uxp/ui-lib";
import { createLogger } from "redux-logger";
import { castReducer } from "../features/cast/castSlice";
import { flashbackReducer } from "../features/flashback/flashbackSlice";
import { highlightListenerMiddleware } from "../features/highlight/highlightListeners";
import { highlightReducer } from "../features/highlight/highlightSlice";
import { scanReducer } from "../features/library/scanSlice";
import { picApi } from "./picApi";

export const createStore = () => {
    const logger = createLogger({
        predicate: () => process.env.NODE_ENV === "development",
        collapsed: true,
    });

    return configureStore({
        reducer: {
            remoteApp: remoteAppReducer,
            [picApi.reducerPath]: picApi.reducer,
            scan: scanReducer,
            cast: castReducer,
            flashback: flashbackReducer,
            highlight: highlightReducer,
        },
        devTools: process.env.NODE_ENV === "development",
        middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(picApi.middleware, highlightListenerMiddleware.middleware, logger),
    });
};

export type AppStore = ReturnType<typeof createStore>;
export type RootState = ReturnType<AppStore["getState"]>;
export type AppDispatch = AppStore["dispatch"];
