import PlaylistRemoveIcon from "@mui/icons-material/PlaylistRemove";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React from "react";
import { ViewerTools } from "./PhotoViewer";

/** "Take this photo out of the list I came from" for the viewer (an album, a tag): a top-bar button and the X key. The page does the work and shows Undo. */
export type TakeOut = { label: string; run: (photoId: number) => void };

export const useTakeOutTool = (takeOut: TakeOut | undefined, photoId: number | undefined): ViewerTools | undefined => {
    const portalContainer = usePortalContainerRef();
    if (!takeOut) return undefined;
    return {
        help: [`x: ${takeOut.label.toLowerCase()}`],
        buttons: photoId !== undefined && (
            <TooltipIconButton
                tooltip={`${takeOut.label} (X)`}
                tooltipPortal={portalContainer}
                sx={{ color: "common.white" }}
                onClick={() => takeOut.run(photoId)}
            >
                <PlaylistRemoveIcon />
            </TooltipIconButton>
        ),
        onKeyDown: (e) => {
            if (photoId === undefined || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "x") return false;
            takeOut.run(photoId);
            return true;
        },
    };
};
