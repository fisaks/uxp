import { mountRemoteApp } from "@uxp/ui-lib";
import VidApp from "./VidApp";
import VidSettings from "./VidSettings";
import VidSystem from "./VidSystem";
import { createStore } from "./app/store";
const styleInsert = require("../../tools/src/insert-function.cjs");

declare const module: __WebpackModuleApi.Module;

// The page that is mounted is chosen by the data-app-option of the HTML page: index.html is the app, system.html the System Center panel, settings.html the Video entry of My Settings.
const PAGES = {
    VidApp,
    SystemView: VidSystem,
    SettingsView: VidSettings,
};

export const initApplication = (documentRoot: ShadowRoot | Document) => {
    const app = mountRemoteApp({ documentRoot, pages: PAGES, defaultPage: "VidApp", store: createStore(), styleInsert });
    if (process.env.NODE_ENV === "development" && module.hot) {
        module.hot.accept(["./VidApp", "./VidSystem", "./VidSettings"], () => {
            app.rerender(
                app.main === "SystemView"
                    ? require("./VidSystem").default
                    : app.main === "SettingsView"
                      ? require("./VidSettings").default
                      : require("./VidApp").default
            );
        });
    }
    return app.unmount;
};
if (!window.__UXP_PORTAL__) {
    initApplication(document);
}
