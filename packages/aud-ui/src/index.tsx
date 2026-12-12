import { mountRemoteApp } from "@uxp/ui-lib";
import AudioApp from "./AudioApp";
import AudioHealth from "./AudioHealth";
import AudioSystem from "./AudioSystem";
import { createStore } from "./app/store";
const styleInsert = require("../../tools/src/insert-function.cjs");

declare const module: __WebpackModuleApi.Module;

// The page that is mounted is chosen by the data-app-option of the HTML page: index.html is the app, system.html the System Center panel and health.html
// the background health check.
const PAGES = {
    AudioApp,
    SystemView: AudioSystem,
    HealthView: AudioHealth,
};

export const initApplication = (documentRoot: ShadowRoot | Document) => {
    const app = mountRemoteApp({ documentRoot, pages: PAGES, defaultPage: "AudioApp", store: createStore(), styleInsert });
    if (process.env.NODE_ENV === "development" && module.hot) {
        module.hot.accept(["./AudioApp", "./AudioSystem", "./AudioHealth"], () => {
            app.rerender(
                app.main === "SystemView"
                    ? require("./AudioSystem").default
                    : app.main === "HealthView"
                      ? require("./AudioHealth").default
                      : require("./AudioApp").default
            );
        });
    }
    return app.unmount;
};
if (!window.__UXP_PORTAL__) {
    initApplication(document);
}
