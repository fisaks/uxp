import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import CheckIcon from "@mui/icons-material/Check";
import { ButtonBase, IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Stack } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { defaultDirection, Sort, SortField } from "./sortEntries";

const FIELDS: { field: SortField; label: string }[] = [
    { field: "title", label: "Title" },
    { field: "rating", label: "TMDB score" },
    { field: "added", label: "Date added" },
];

const RANK = { field: "rank" as const, label: "Rank" };

type SortPickerProps = {
    sort: Sort;
    onChange: (sort: Sort) => void;
    /** Whether the order the entries came in, such as the best match of a search, is one of the choices. */
    withRank?: boolean;
};

/** The field the list is sorted by, which opens the list of the fields, and an arrow that turns the direction. */
export const SortPicker: React.FC<SortPickerProps> = ({ sort, onChange, withRank }) => {
    const portalContainer = usePortalContainerRef();
    const [anchor, setAnchor] = useState<HTMLElement | null>(null);
    const fields = withRank ? [RANK, ...FIELDS] : FIELDS;
    const selected = fields.find((f) => f.field === sort.field) ?? fields[0];

    return (
        <Stack direction="row" alignItems="center">
            <ButtonBase
                aria-label="Sort by"
                onClick={(event) => setAnchor(event.currentTarget)}
                sx={{ color: "text.secondary", font: "inherit", pl: 0.5, py: 0.25, borderRadius: 1 }}
            >
                {selected.label}
                <ArrowDropDownIcon />
            </ButtonBase>
            {sort.field !== "rank" && (
                <IconButton
                    size="small"
                    sx={{ color: "text.secondary" }}
                    aria-label={sort.direction === "asc" ? "Ascending" : "Descending"}
                    onClick={() => onChange({ ...sort, direction: sort.direction === "asc" ? "desc" : "asc" })}
                >
                    {sort.direction === "asc" ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />}
                </IconButton>
            )}
            <Menu anchorEl={anchor} open={anchor !== null} onClose={() => setAnchor(null)} container={() => portalContainer.current}>
                {fields.map(({ field, label }) => (
                    <MenuItem
                        key={field}
                        onClick={() => {
                            setAnchor(null);
                            if (field !== sort.field) onChange({ field, direction: defaultDirection(field) });
                        }}
                    >
                        <ListItemIcon>{field === sort.field && <CheckIcon fontSize="small" />}</ListItemIcon>
                        <ListItemText>{label}</ListItemText>
                    </MenuItem>
                ))}
            </Menu>
        </Stack>
    );
};
