import { Typography, useMediaQuery, useTheme } from "@mui/material";
import { generateFullLink } from "@uxp/common";
import { AppBodyContent, LeftSideBar, SidebarMenuItems } from "@uxp/ui-lib";
import React, { useMemo } from "react";
import { useSelector } from "react-redux";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { selectSettingsApps } from "../navigation/navigationSelectors";
import { SettingsPanelRemoteApp } from "../remote-app/SettingsPanelRemoteApp";
import GeneralSettingsPage from "./GeneralSettingsPage";

type MySettingsPageProps = {
    basePath?: string;
};

const MySettingsPage: React.FC<MySettingsPageProps> = ({ basePath }) => {
    const theme = useTheme();
    const isDesktop = useMediaQuery(theme.breakpoints.up("md"));
    const location = useLocation();
    const settingsApps = useSelector(selectSettingsApps);

    const menuItems: SidebarMenuItems[] = useMemo(
        () => [
            ...(settingsApps.length ? [{ label: "Platform", link: null, heading: true }] : []),
            {
                label: "General",
                link: generateFullLink(basePath, "general"),
                component: Link,
                componentProp: "to",
                active: location.pathname === generateFullLink(basePath, "general") || location.pathname === basePath,
            },
            {
                label: "Theme",
                link: generateFullLink(basePath, "theme"),
                component: Link,
                componentProp: "to",
                active: location.pathname === generateFullLink(basePath, "theme"),
            },
            ...(settingsApps.length ? [{ label: "Applications", link: null, heading: true }] : []),
            ...settingsApps.map((app) => {
                const link = generateFullLink(basePath, app.appId);
                return {
                    label: app.appName,
                    link,
                    component: Link,
                    componentProp: "to",
                    active: location.pathname === link,
                };
            }),
        ],
        [location.pathname, basePath, settingsApps]
    );

    return (
        <>
            <LeftSideBar isDesktop={isDesktop} menuItems={menuItems} />

            <AppBodyContent appHaveOwnLeftSideBar={true}>
                <Typography variant="h1" component="h1">
                    My Settings
                </Typography>

                <Routes>
                    {settingsApps.map((app) => (
                        <Route key={app.appId} path={app.appId} element={<SettingsPanelRemoteApp appIdentifier={app.appId} />} />
                    ))}
                    <Route path="theme" element={<GeneralSettingsPage page="theme" />} />
                    <Route path="*" element={<GeneralSettingsPage page="general" />} />
                </Routes>
            </AppBodyContent>
        </>
    );
};

export default MySettingsPage;
