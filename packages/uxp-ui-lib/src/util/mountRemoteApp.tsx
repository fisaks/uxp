import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import React from "react";
import ReactDOM from "react-dom/client";
import { Provider } from "react-redux";
import { ShadowRootProvider } from "../features/shadow-root/ShadowRootProvider";
import { getAppOption, getUxpAppIdentifier, getUxpContentId, initializeConfig } from "./appConfig";

// Set by webpack: the public path the chunks of the app are loaded from.
declare let __webpack_public_path__: string;

const ROOT_KEY = "__UXP_APP_ROOT__";

type RootElement = HTMLElement & { [ROOT_KEY]?: ReactDOM.Root };

type MountRemoteAppOptions<Page extends string> = {
    /** The document, or the shadow root when the app runs inside UXP. */
    documentRoot: ShadowRoot | Document;
    /** The pages of the app. The HTML page chooses one with data-app-option `{ "main": "<key>" }`. */
    pages: Record<Page, React.ComponentType>;
    defaultPage: NoInfer<Page>;
    /** Redux store of the app. */
    store: React.ComponentProps<typeof Provider>["store"];
    /** `tools/src/insert-function.cjs` of the app bundle; its `init` copies dynamically added styles into the shadow root. */
    styleInsert: { init: (container: ParentNode) => void };
};

type MountedRemoteApp<Page extends string> = {
    /** The page that was mounted. */
    main: Page;
    /** Renders another component, used by hot reload. */
    rerender: (page: React.ComponentType) => void;
    unmount: () => void;
};

/**
 * Mounts a remote app: config, Emotion cache, one React root per root element, Redux, shadow root context.
 * `module.hot.accept` has to stay in the app's own index.tsx (webpack needs the literal module paths there) and call `rerender`.
 */
export function mountRemoteApp<Page extends string>({
    documentRoot,
    pages,
    defaultPage,
    store,
    styleInsert,
}: MountRemoteAppOptions<Page>): MountedRemoteApp<Page> {
    const container = documentRoot instanceof Document ? documentRoot.head : documentRoot;
    const rootElement = documentRoot.getElementById("root") as RootElement | null;
    if (!rootElement) {
        throw new Error("Root element not found. Ensure you have an element with id 'root' in your HTML.");
    }
    __webpack_public_path__ = initializeConfig(rootElement) ?? "";

    // tiptap calls createRange on the document, a shadow root does not have it
    if (!(documentRoot as Document).createRange) {
        (documentRoot as Document).createRange = () => {
            const range = document.createRange();
            range.selectNodeContents(documentRoot);
            return range;
        };
    }

    styleInsert.init(container);
    const cache = createCache({
        key: `${getUxpAppIdentifier()}-${getUxpContentId()}`.toLowerCase().replace(/[^a-z-]/g, ""),
        container,
    });

    // The root is kept on the element so createRoot is not called twice on it
    const root = (rootElement[ROOT_KEY] ??= ReactDOM.createRoot(rootElement));

    const rerender = (Page: React.ComponentType) => {
        root.render(
            <React.StrictMode>
                <Provider store={store}>
                    <CacheProvider value={cache}>
                        <ShadowRootProvider documentRoot={documentRoot}>
                            <Page />
                        </ShadowRootProvider>
                    </CacheProvider>
                </Provider>
            </React.StrictMode>
        );
    };

    const main = getAppOption<{ main?: Page }>()?.main ?? defaultPage;
    rerender(pages[main]);

    return {
        main,
        rerender,
        unmount: () => {
            try {
                root.unmount();
            } finally {
                delete rootElement[ROOT_KEY];
            }
        },
    };
}
