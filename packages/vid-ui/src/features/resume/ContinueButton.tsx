import ComputerIcon from "@mui/icons-material/Computer";
import OpenInBrowserIcon from "@mui/icons-material/OpenInBrowser";
import ReplayIcon from "@mui/icons-material/Replay";
import { Button, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { INLINE_PLAYER_ID } from "@vid/common";
import React, { useState } from "react";
import { PLAYER_TAB_ID } from "../browser-player/browserPlayerLink";
import { useBrowserPlayer } from "../browser-player/useBrowserPlayer";
import { useGetCastGroupsQuery } from "../cast-group/castGroup.api";
import { groupMembersText } from "../cast/castText";
import { useCast } from "../cast/useCast";
import { ContinueTarget } from "./continueTarget";

type ContinueButtonProps = {
    target: ContinueTarget;
    label?: React.ReactNode;
    /** Plays the target in the inline player of the page. The page plays the first clip, from the position. */
    onInline: (target: ContinueTarget) => void;
};

/**
 * Plays on from where the user stopped. It always asks where to play, with the place played on last first, so a continue
 * can as easily be moved to another place.
 */
export const ContinueButton: React.FC<ContinueButtonProps> = ({ target, label = "Continue", onInline }) => {
    const portalContainer = usePortalContainerRef();
    const { state, editQueue } = useCast();
    const { data: groups = [] } = useGetCastGroupsQuery();
    const { player: playerTab, send: sendToPlayerTab } = useBrowserPlayer();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);

    const sessions = state?.sessions.filter((s) => s.deviceId !== PLAYER_TAB_ID) ?? [];
    const all = [
        { id: INLINE_PLAYER_ID, name: "This page", secondary: "Plays here", busy: false },
        { id: PLAYER_TAB_ID, name: "Player tab", secondary: "A tab of this browser", busy: playerTab !== undefined },
        ...groups.map((g) => ({ id: g.id, name: g.name, secondary: groupMembersText(g), busy: sessions.some((s) => s.deviceId === g.id) })),
        ...(state?.devices ?? []).map((d) => ({
            id: d.id,
            name: d.name,
            secondary: d.model,
            busy: sessions.some((s) => s.deviceId === d.id),
        })),
    ];

    // The place the user played on last is the first of the list.
    const places = [...all.filter((p) => p.id === target.deviceId), ...all.filter((p) => p.id !== target.deviceId)];

    // The player tab opens from the click, so it is asked for before anything is waited for.
    const playOn = async (id: string) => {
        setAnchor(null);
        const { clipIds, positionSec } = target;
        if (id === INLINE_PLAYER_ID) return onInline(target);
        if (id === PLAYER_TAB_ID) return sendToPlayerTab({ action: "replace", clipIds, positionSec });
        // A group with the player tab asks for the tab first, which then plays along with the group.
        if (groups.some((g) => g.id === id && g.browser)) sendToPlayerTab({ action: "replace", clipIds, positionSec, follow: id });
        await editQueue(id, { action: "replace", clipIds, positionSec });
    };

    return (
        <>
            <Button size="small" startIcon={<ReplayIcon />} onClick={(event) => setAnchor(event.currentTarget)}>
                {label}
            </Button>
            <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)} container={() => portalContainer.current}>
                {places.map((place) => (
                    <MenuItem key={place.id} onClick={() => void playOn(place.id)}>
                        <ListItemIcon>
                            {place.id === INLINE_PLAYER_ID ? <ComputerIcon /> : place.id === PLAYER_TAB_ID ? <OpenInBrowserIcon /> : null}
                        </ListItemIcon>
                        <ListItemText
                            secondary={[
                                place.id === target.deviceId && "Played here last",
                                place.busy && "Playing something",
                                place.secondary,
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        >
                            {place.name}
                        </ListItemText>
                    </MenuItem>
                ))}
            </Menu>
        </>
    );
};
