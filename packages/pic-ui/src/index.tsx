import { mountRemoteApp } from "@uxp/ui-lib";
import PicAdmin from "./PicAdmin";
import PicApp from "./PicApp";
import PicHealth from "./PicHealth";
import { createStore } from "./app/store";
const styleInsert = require("../../tools/src/insert-function.cjs");

declare const module: __WebpackModuleApi.Module;

// The page that is mounted is chosen by the data-app-option of the HTML page: index.html is the app, admin.html the page of PIC in the Control Panel, health.html the background health check.
const PAGES = { PicApp, AdminView: PicAdmin, HealthView: PicHealth };

export const initApplication = (documentRoot: ShadowRoot | Document) => {
    const app = mountRemoteApp({ documentRoot, pages: PAGES, defaultPage: "PicApp", store: createStore(), styleInsert });
    if (process.env.NODE_ENV === "development" && module.hot) {
        module.hot.accept(["./PicApp", "./PicAdmin", "./PicHealth"], () => {
            app.rerender(
                app.main === "HealthView" ? require("./PicHealth").default : app.main === "AdminView" ? require("./PicAdmin").default : require("./PicApp").default
            );
        });
    }
    return app.unmount;
};
if (!window.__UXP_PORTAL__) {
    initApplication(document);
}
