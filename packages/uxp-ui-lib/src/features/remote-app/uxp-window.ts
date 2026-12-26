// packages/uxp-common/src/uxp-window.ts
import type { Theme } from "@mui/material";
import { HealthSnapshot, UserPublic } from "@uxp/common";
import { ThemeEffectMeta } from "../../components/theme/theme";


export type UxpWindowApi = {
    theme?: Theme;
    defaultTheme: string;
    updateTheme: (mode: Theme) => void;
    getUser: () => UserPublic | undefined;
    /** The user's language (BCP 47 tag, e.g. "sv"). Read-only; changes are broadcast with `uxpLocaleChange`. */
    locale?: string;
    /** Current theme's effect metadata, or undefined if no effect available */
    themeEffect?: ThemeEffectMeta;
    signal: {
        health: (snapshot: HealthSnapshot) => void;
    };
    navigation: {
        updateRemoteSubRoute: (rootpath: string, subRoute: string) => void;
        requestBaseNavigation: (type: "route" | "hash", identifier: string, subRoute?: string) => void;
    };
};

export const UXP_LOCALE_CHANGE_EVENT = "uxpLocaleChange";

/** The user's language from UXP, "en" when running standalone. */
export function getUxpLocale(): string {
    return getUxpWindow()?.locale ?? "en";
}

export function getUxpWindow(): UxpWindowApi | undefined {
    // We trust the UXP runtime to provide this shape.
    // The browser contract itself remains defensive.
    return window.uxp as UxpWindowApi | undefined;
}