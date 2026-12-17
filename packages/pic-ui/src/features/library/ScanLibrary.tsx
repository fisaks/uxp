import RefreshIcon from "@mui/icons-material/Refresh";
import { Alert, Box, Button, CircularProgress, LinearProgress } from "@mui/material";
import React from "react";
import { useAppSelector } from "../../hooks";
import { useScanLibraryMutation } from "./library.api";
import { selectScanState } from "./scanSelectors";

/** Looks at the photo folder again, which is what finds new files. The server pushes the progress over the WebSocket. */
export const ScanLibrary: React.FC = () => {
    const [scanLibrary, { isLoading }] = useScanLibraryMutation();
    const state = useAppSelector(selectScanState);
    const scanning = isLoading || Boolean(state?.scanning);
    const known = scanning && state && state.total > 0;

    return (
        <Box sx={{ p: { xs: 1, sm: 0 }, pb: 1 }}>
            <Button
                onClick={() => void scanLibrary()}
                disabled={scanning}
                startIcon={scanning ? <CircularProgress size={18} /> : <RefreshIcon />}
            >
                {known
                    ? `Scanning the photos... ${state.done} of ${state.total}`
                    : scanning
                      ? "Scanning the photos..."
                      : "Scan the photos again"}
            </Button>
            {known && <LinearProgress variant="determinate" value={(state.done / state.total) * 100} sx={{ mt: 1 }} />}
            {!scanning && state?.error && <Alert severity="error">The scan failed: {state.error}</Alert>}
        </Box>
    );
};
