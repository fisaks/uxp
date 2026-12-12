import { mountRemoteApp } from "@uxp/ui-lib";
import { createStore } from "./app/store";
import H2CApp from "./H2CApp";
const styleInsert = require("../../tools/src/insert-function.cjs");

declare const module: __WebpackModuleApi.Module;

export const initApplication = (documentRoot: ShadowRoot | Document) => {
    const app = mountRemoteApp({
        documentRoot,
        pages: { H2CApp },
        defaultPage: "H2CApp",
        store: createStore(),
        styleInsert,
    });
    if (process.env.NODE_ENV === "development" && module.hot) {
        module.hot.accept("./H2CApp", () => {
            app.rerender(require("./H2CApp").default);
        });
    }
    return app.unmount;
};
if (!window.__UXP_PORTAL__) {
    initApplication(document);
}
