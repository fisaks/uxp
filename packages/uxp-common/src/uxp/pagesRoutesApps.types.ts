export type AccessType = "unauthenticated" | "authenticated" | "role-based";

export type AppConfigData = {
    /**
      * Base path the remote app itself is mounted under.
      *
      * This is the app's own runtime path (UI + assets),
      * NOT the public UXP path.
      *
      * Used by the reverse proxy to map requests to the remote app.
      *
      * Example: "/h2c"
      */
    contextPath: string;
    /**
     * WebSocket path used by the remote app.
     *
     * By default, UXP assumes the WebSocket endpoint is:
     *   /{contextPath}/ws-api
     *
     * This value overrides only the trailing WebSocket path.
     * It is ALWAYS prefixed with `/{contextPath}/` by the reverse proxy,
     * so `contextPath` must NOT be included here.
     *
     * The value must match the remote app's root mount element
     * `data-ws-path` attribute.
     *
     * Example:
     *   wsPath: "ws"   →  /{contextPath}/ws
     */
    wsPath?: string;
    /**
     * Indicates whether the app's WebSocket connection is public (no auth required).
     */
    wsPublic?: boolean;
    /**
     * Main application entry point mounted by UXP.
     *
     * This HTML page represents the primary UI of the remote application
     * and is rendered when the user navigates to the app inside UXP.
     *
     * This field is required for every active app.
     */
    mainEntry: string;
    /**
     * Optional entry point used by UXP to mount a *faceless* UI for this app
     * in order to establish a persistent WebSocket connection for
     * health / status reporting.
     *
     * The referenced HTML page is expected to mount a minimal React root
     * (no visible UI) and include a `data-app-option` attribute, e.g.:
     *
     *   data-app-option='{"main": "HealthView"}'
     *
     * This entry point:
     * - is mounted independently of the main application UI
     * - allows the app to emit health/status events over WebSocket
     * - enables UXP to show system state even when the main UI is not open
     *
     * If not defined, the app does not participate in UXP health reporting.
     */
    healthEntry?: string;

    /**
     * Optional entry point used by UXP to mount the application's
     * System Center panel.
     *
     * This entry point is expected to render a *visible* UI that exposes
     * operational or diagnostic controls
     *
     * The System Center UI is rendered inside a UXP-managed
     * drawer or panel and may be mounted on demand.
     *
     * The referenced HTML page should include a `data-app-option`
     * attribute indicating the system root component, e.g.:
     *
     *   data-app-option='{"main": "SystemView"}'
     *
     * If not defined, the app does not expose a System Center UI.
     */
    systemEntry?: string;
    /**
     * Defines the sort order of the app in the system capabilities list. Lower numbers appear first.
     * If not defined, the app will be sorted alphabetically after the apps with defined sort order.
    */
    systemSortOrder?: number;

    /**
     * Optional entry point used by UXP to mount the application's
     * settings view inside the user's My Settings page.
     *
     * The settings view is rendered by UXP in a left-navigation entry named
     * after the app. The settings themselves belong to the remote app
     * (stored by its own BFF), UXP only renders the UI.
     *
     * The referenced HTML page should include a `data-app-option`
     * attribute indicating the settings root component, e.g.:
     *
     *   data-app-option='{"main": "SettingsView"}'
     *
     * If not defined, the app has no entry in My Settings.
     */
    settingsEntry?: string;
    /** The name of the app in the My Settings navigation. If not defined, the name of the app is used. */
    settingsLabel?: string;
    /**
     * Defines the sort order of the app in My Settings. Lower numbers appear first.
     * If not defined, the app will be sorted alphabetically after the apps with defined sort order.
     */
    settingsSortOrder?: number;

    /**
     * Optional entry point used by UXP to mount the application's admin page
     * inside the Control Panel (admins only): configuration for the whole
     * install, not per user (that is `settingsEntry`) and not live status
     * (that is `systemEntry`).
     *
     * The page is rendered by UXP in a left-navigation entry of the Control
     * Panel. The settings belong to the remote app (stored by its own BFF),
     * UXP only renders the UI. The HTML root should have e.g.:
     *
     *   data-app-option='{"main": "AdminView"}'
     *
     * If not defined, the app has no entry in the Control Panel.
     */
    adminEntry?: string;
    /** The name of the app in the Control Panel navigation. If not defined, the name of the app is used. */
    adminLabel?: string;
    /** Sort order of the app in the Control Panel (after the built-in pages). Lower numbers first; the rest alphabetically. */
    adminSortOrder?: number;

    /**
     * Additional options passed to the remote app via the root mount element.
     *
     * These are usually predefined in the remote app's `index.html`
     * as a `data-app-option` attribute.
     *
     * The reverse proxy injects / overrides this value as:
     *   data-app-option="<json>"
     *
     * Any existing `data-app-option` on the root element is overwritten.
     * The remote app is responsible for reading and interpreting the values.
     */
    appOption?: Record<string, string | boolean | number | object>;
};

/**
 * Partial override of `AppConfigData` applied at content-placement level.
 */
export type PageAppsConfigData = Partial<AppConfigData> & {};

export type PageType = "fullWidth" | "leftNavigation";
export type PageConfigData = {
    /**
    * Page layout type.
    *
    * - fullWidth: content spans the full page
    * - leftNavigation: UXP left navigation is shown
    */
    pageType: PageType;

    /**
    * Route group used to populate the left navigation.
    * Only relevant when pageType is "leftNavigation".
    */
    routeLinkGroup?: string;
};

export type RouteConfigData = {
    /**
    * Client-side redirect target.
    * When set, this route renders a <Navigate /> instead of a page.
    */
    redirect?: string;
};

/**
 * Configuration needed to fetch a remote app's resources.
 * like entry html or assets.
 */
export type RemoteAppConfiguration = Readonly<{
    /**
     * App identifier of the remote app.
     */
    appIdentifier: string;
    /**
     * Remote app host (protocol + hostname + port).
     */
    baseUrl: string;
    /**
     * Merged app configuration with possible content-level overrides.
     */
    config: AppConfigData;
    /**
     * Optional content ID for the specific page content placement.
     */
    contentId?: string;
}>;
