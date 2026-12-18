import { Box, Button } from "@mui/material";
import React from "react";
import { Link } from "react-router-dom";
import { ScanLibrary } from "./ScanLibrary";

/** The upkeep of the library: look at the folder again, fix guessed dates, the Trash. */
export const LibraryPage = () => (
    <Box sx={{ p: { xs: 1, sm: 2 } }}>
        <ScanLibrary />
        <Button component={Link} to="/guessed">
            Guessed dates
        </Button>
        <Button component={Link} to="/trash">
            Trash
        </Button>
    </Box>
);
