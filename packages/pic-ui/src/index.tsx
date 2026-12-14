import { mountRemoteApp } from "@uxp/ui-lib";
import PicApp from "./PicApp";
import { createStore } from "./app/store";
const styleInsert = require("../../tools/src/insert-function.cjs");

declare const module: __WebpackModuleApi.Module;

const PAGES = { PicApp };

export const initApplication = (documentRoot: ShadowRoot | Document) => {
    const app = mountRemoteApp({ documentRoot, pages: PAGES, defaultPage: "PicApp", store: createStore(), styleInsert });
    if (process.env.NODE_ENV === "development" && module.hot) {
        module.hot.accept(["./PicApp"], () => {
            app.rerender(require("./PicApp").default);
        });
    }
    return app.unmount;
};
if (!window.__UXP_PORTAL__) {
    initApplication(document);
}
