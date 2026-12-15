import { Alert, Box } from "@mui/material";
import { AppBodyContent } from "@uxp/ui-lib";
import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useGetStatusQuery } from "./features/status/status.api";
import { TimelineGrid } from "./features/timeline/TimelineGrid";

const HomePage = () => {
    const { data, isError } = useGetStatusQuery();
    return (
        <Box sx={{ p: { xs: 0, sm: 2 } }}>
            {isError && <Alert severity="error">The photo server cannot be reached</Alert>}
            {data && !data.mediaRootAvailable && <Alert severity="warning">The folder with the photos is not set or cannot be read</Alert>}
            <TimelineGrid />
        </Box>
    );
};

export const PicBody = () => (
    <AppBodyContent appHaveOwnLeftSideBar={false}>
        <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="*" element={<Navigate to="/" replace={true} />} />
        </Routes>
    </AppBodyContent>
);
