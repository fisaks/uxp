import { mountRemoteApp } from "@uxp/ui-lib";
import { createStore } from "./app/store";
import DemoApp from "./DemoApp";
import DemoView from "./DemoView";
const styleInsert = require("../../tools/src/insert-function.cjs");

declare const module: __WebpackModuleApi.Module;

export const initApplication = (documentRoot: ShadowRoot | Document) => {
    const app = mountRemoteApp({
        documentRoot,
        pages: { DemoApp, DemoView },
        defaultPage: "DemoApp",
        store: createStore(),
        styleInsert,
    });
    if (process.env.NODE_ENV === "development" && module.hot) {
        module.hot.accept(["./DemoApp", "./DemoView"], () => {
            app.rerender(require(`./${app.main}`).default);
        });
    }
    return app.unmount;
};
if (!window.__UXP_PORTAL__) {
    initApplication(document);
}
