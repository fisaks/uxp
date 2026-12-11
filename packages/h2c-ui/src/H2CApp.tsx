import { RemoteAppListener, RemoteNavigationListener, UxpTheme } from "@uxp/ui-lib";
import React, { useMemo } from "react";
import { BrowserRouter } from "react-router-dom";
import { getBaseRoutePath } from "@uxp/ui-lib";
import { H2CBody } from "./H2CBody";
import { WebSocketConfig } from "./WebSocketConfig";

const H2CApp: React.FC = () => {
    const basePath = useMemo(() => getBaseRoutePath(), []);
    return (
        <UxpTheme>
            <WebSocketConfig>

                <RemoteAppListener />

                <BrowserRouter basename={basePath}>
                    <RemoteNavigationListener locationRoot={basePath} />
                    <H2CBody />
                </BrowserRouter>
            </WebSocketConfig>
        </UxpTheme>
    );
};

export default H2CApp;
