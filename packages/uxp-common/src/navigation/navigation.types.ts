import { PageConfigData, RouteConfigData } from "../uxp/pagesRoutesApps.types";

export type NavigationResponse = {
    routes: NavigationRoute[];
    tags: NavigationTags;
    system: SystemAppMeta[];
    settings: SettingsAppMeta[];
    /** Apps with a page in the Control Panel; empty unless the user is an admin. */
    admin: AdminAppMeta[];
};
export type NavigationRoute = {
    routePattern: string;
    link?: string;
    identifier: string;
    config?: RouteConfigData;
    page?: {
        identifier: string;
        name: string;
        config: PageConfigData;
        contents: {
            uuid: string;
            internalComponent?: string;
        }[];
    };
};

export type NavigationTags = Record<string, string[]>;

export type SystemAppMeta = {
    appId: string;
    appName: string;
    capabilities: {
        health: boolean;
        systemPanel: boolean;
    };
};

export type SettingsAppMeta = {
    appId: string;
    appName: string;
};

export type AdminAppMeta = {
    appId: string;
    appName: string;
};
