import ImageIcon from "@mui/icons-material/Image";
import { Alert, Box, Button, CircularProgress, LinearProgress } from "@mui/material";
import React, { useEffect, useState } from "react";
import { useGetPrefetchStateQuery, useStartPrefetchMutation } from "./library.api";

const POLL_MS = 2000;

/** Makes the thumbnails and previews of every photo ahead of time, so neither the timeline nor the first open of a photo waits for them. The state is polled while it runs. */
export const PrefetchLibrary: React.FC = () => {
    const [start, { isLoading }] = useStartPrefetchMutation();
    const [polling, setPolling] = useState(false);
    const { data, refetch } = useGetPrefetchStateQuery(undefined, { refetchOnMountOrArgChange: true, pollingInterval: polling ? POLL_MS : 0 });
    useEffect(() => setPolling(Boolean(data?.running)), [data?.running]);
    const running = isLoading || Boolean(data?.running);
    const known = running && data && data.total > 0;

    return (
        <Box>
            <Button
                onClick={() => void start().unwrap().then(() => refetch())}
                disabled={running}
                startIcon={running ? <CircularProgress size={18} /> : <ImageIcon />}
            >
                {known ? `Making thumbnails and previews... ${data.done} of ${data.total}` : running ? "Making thumbnails and previews..." : "Make all thumbnails and previews"}
            </Button>
            {known && <LinearProgress variant="determinate" value={(data.done / data.total) * 100} sx={{ mt: 1 }} />}
            {!running && data && data.failed > 0 && <Alert severity="warning">{data.failed} photos could not be read.</Alert>}
        </Box>
    );
};
