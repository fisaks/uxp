import { Box } from "@mui/material";
import React from "react";

/** A small NEW chip for the corner of a poster. The poster has to be `position: relative`. */
export const NewBadge: React.FC = () => (
    <Box
        sx={{
            position: "absolute",
            top: 4,
            left: 4,
            px: 1,
            borderRadius: 999,
            bgcolor: "primary.main",
            color: "primary.contrastText",
            fontSize: 11,
            fontWeight: 700,
            lineHeight: "18px",
            letterSpacing: 0.5,
            pointerEvents: "none",
        }}
    >
        NEW
    </Box>
);
