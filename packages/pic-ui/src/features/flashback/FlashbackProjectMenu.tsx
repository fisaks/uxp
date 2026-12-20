import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import CheckIcon from "@mui/icons-material/Check";
import { Divider, ListItemIcon, Menu, MenuItem } from "@mui/material";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useCreateFlashbackMutation, useGetFlashbacksQuery, useOpenFlashbackMutation } from "./flashback.api";
import { FLASHBACK_LABEL } from "./useAddToFlashback";

/** A button for the page header: opens the list of projects to switch to one, or to start a new one. */
export const FlashbackProjectMenu = ({ canCreate }: { canCreate: boolean }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const { data } = useGetFlashbacksQuery();
    const [open] = useOpenFlashbackMutation();
    const [create] = useCreateFlashbackMutation();
    const close = () => setAnchor(null);
    return (
        <>
            <TooltipIconButton tooltip="Switch Flashback" tooltipPortal={portalContainer} onClick={(e) => setAnchor(e.currentTarget)}>
                <ArrowDropDownIcon />
            </TooltipIconButton>
            <Menu anchorEl={anchor} open={!!anchor} onClose={close} container={portalContainer.current}>
                {data?.map((f) => (
                    <MenuItem
                        key={f.id}
                        selected={f.active}
                        onClick={() => {
                            close();
                            if (!f.active) void open(f.id);
                        }}
                    >
                        <ListItemIcon>{f.active && <CheckIcon fontSize="small" />}</ListItemIcon>
                        {f.name ?? FLASHBACK_LABEL} ({f.photoCount})
                    </MenuItem>
                ))}
                <Divider />
                <MenuItem
                    disabled={!canCreate}
                    onClick={() => {
                        close();
                        void create();
                    }}
                >
                    New {FLASHBACK_LABEL}
                    {!canCreate && " (this one is empty)"}
                </MenuItem>
            </Menu>
        </>
    );
};
