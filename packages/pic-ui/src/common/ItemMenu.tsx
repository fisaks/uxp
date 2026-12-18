import MoreVertIcon from "@mui/icons-material/MoreVert";
import { IconButtonProps, Menu, MenuItem, Switch } from "@mui/material";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";

/** One entry of a ⋯ menu; `children` makes it open a second list (e.g. "Merge into…"). */
export type MenuEntry = {
    label: string;
    onClick?: () => void;
    color?: "error";
    disabled?: boolean;
    children?: MenuEntry[];
    /** Shows a switch with this state; the menu stays open when it is flipped. */ checked?: boolean;
};

/** A ⋯ button with a menu. Used for albums and tags both on their tiles and in the page header. */
export const ItemMenuButton = ({
    items,
    label,
    ...buttonProps
}: { items: MenuEntry[]; label: string } & Omit<IconButtonProps, "onClick">) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const [sub, setSub] = useState<MenuEntry[] | null>(null);
    const close = () => {
        setAnchor(null);
        setSub(null);
    };
    const pick = (m: MenuEntry) => {
        if (m.children) return setSub(m.children);
        if (m.checked !== undefined) return m.onClick?.();
        close();
        m.onClick?.();
    };
    const list = sub ?? items;
    return (
        <>
            <TooltipIconButton tooltip={label} tooltipPortal={portalContainer} onClick={(e) => setAnchor(e.currentTarget)} {...buttonProps}>
                <MoreVertIcon fontSize="inherit" />
            </TooltipIconButton>
            <Menu anchorEl={anchor} open={!!anchor} onClose={close} container={portalContainer.current}>
                {list.map((m) => (
                    <MenuItem
                        key={m.label}
                        disabled={m.disabled}
                        sx={m.color ? { color: `${m.color}.main` } : undefined}
                        onClick={() => pick(m)}
                    >
                        {m.label}
                        {m.checked !== undefined && <Switch edge="end" size="small" checked={m.checked} sx={{ ml: 2 }} />}
                    </MenuItem>
                ))}
            </Menu>
        </>
    );
};
