import { mountRemoteApp } from "@uxp/ui-lib";
import { createStore } from "./app/store";
import UHNApp from "./UHNApp";
import UHNHealth from "./UHNHealth";
import UHNSystem from "./UHNSystem";
const styleInsert = require("../../tools/src/insert-function.cjs");

declare const module: __WebpackModuleApi.Module;

const PAGES = {
    UHNApp,
    HealthView: UHNHealth,
    SystemView: UHNSystem,
};

export const initApplication = (documentRoot: ShadowRoot | Document) => {
    const app = mountRemoteApp({ documentRoot, pages: PAGES, defaultPage: "UHNApp", store: createStore(), styleInsert });
    if (process.env.NODE_ENV === "development" && module.hot) {
        module.hot.accept(["./UHNApp", "./UHNHealth", "./UHNSystem"], () => {
            app.rerender(
                app.main === "SystemView"
                    ? require("./UHNSystem").default
                    : app.main === "HealthView"
                      ? require("./UHNHealth").default
                      : require("./UHNApp").default
            );
        });
    }
    return app.unmount;
};
if (!window.__UXP_PORTAL__) {
    initApplication(document);
}
