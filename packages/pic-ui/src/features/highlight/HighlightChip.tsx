import { Box, Chip } from "@mui/material";
import React from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { selectHighlightItems } from "./highlightSelectors";
import { highlightCleared } from "./highlightSlice";

const MAX_DOTS = 5;

/** Shown in the header while any highlight is on, so it is not forgotten: the colors, a click opens the dialog, the cross switches all off. */
export const HighlightChip = ({ onOpen }: { onOpen: () => void }) => {
    const dispatch = useAppDispatch();
    const items = useAppSelector(selectHighlightItems);
    if (!items.length) return null;
    return (
        <Chip
            size="small"
            clickable
            onClick={onOpen}
            onDelete={() => dispatch(highlightCleared())}
            title="Highlight is on: click to change, the cross turns it off"
            label={
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                    {items.slice(0, MAX_DOTS).map((i) => (
                        <Box key={`${i.kind}-${i.id}`} sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: i.color }} />
                    ))}
                    {items.length > MAX_DOTS && `+${items.length - MAX_DOTS}`}
                </Box>
            }
        />
    );
};
