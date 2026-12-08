import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import CheckIcon from "@mui/icons-material/Check";
import { ButtonBase, ListItemIcon, ListItemText, Menu, MenuItem } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { MovieEdition } from "@vid/common";
import React, { useState } from "react";

type EditionPickerProps = {
    editions: MovieEdition[];
    selectedId: string;
    onPick: (id: string) => void;
};

/** The label of the edition that is shown, which opens the list of the editions of the film to pick another. */
export const EditionPicker: React.FC<EditionPickerProps> = ({ editions, selectedId, onPick }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const selected = editions.find((e) => e.id === selectedId) ?? editions[0];

    return (
        <>
            <ButtonBase
                aria-label="Edition"
                onClick={(event) => setAnchor(event.currentTarget)}
                // A plain line of text, not a button of the theme: the label and the arrow, with no box.
                sx={{ color: "text.secondary", font: "inherit", ml: -0.5, pl: 0.5, py: 0.25, borderRadius: 1 }}
            >
                {selected.label}
                <ArrowDropDownIcon sx={{ color: "common.white", ml: 1 }} />
            </ButtonBase>
            <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)} container={() => portalContainer.current}>
                {editions.map((e) => (
                    <MenuItem
                        key={e.id}
                        onClick={() => {
                            setAnchor(null);
                            onPick(e.id);
                        }}
                    >
                        <ListItemIcon>{e.id === selected.id && <CheckIcon fontSize="small" />}</ListItemIcon>
                        <ListItemText>{e.label}</ListItemText>
                    </MenuItem>
                ))}
            </Menu>
        </>
    );
};
