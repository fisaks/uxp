import { Alert, Box, Button, LinearProgress, Stack, Typography } from "@mui/material";
import { DiscPlan, DriveRip } from "@vid/common";
import React from "react";
import { sendCancelRip, sendRip } from "./ripActions";
import { useActionError } from "./useActionError";
import { sizeText, speedText } from "./DiscIdentityBlock";


/** Ripping the confirmed plan: the button, how far it has come, and how it ended. */
export const DiscRipBlock: React.FC<{ agentId: string; drive: string; plan: DiscPlan; rip?: DriveRip }> = ({
    agentId,
    drive,
    plan,
    rip,
}) => {
    const { error, run } = useActionError();
    if (!plan.confirmed || !plan.titles.some((title) => title.selected)) {
        return null;
    }
    if (rip?.state === "ripping") {
        return (
            <Stack spacing={0.5}>
                <LinearProgress variant={rip.percent === undefined ? "indeterminate" : "determinate"} value={rip.percent} />
                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                    <Typography variant="caption" color="text.secondary">
                        {[
                            `Title #${rip.title} (${rip.position} of ${rip.total})`,
                            rip.percent === undefined ? undefined : `${rip.percent} %`,
                            rip.speed && speedText(rip.speed),
                            rip.canceling ? "Stopping" : rip.stage,
                        ]
                            .filter(Boolean)
                            .join(" · ")}
                    </Typography>
                    <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        disabled={rip.canceling}
                        onClick={() => run(() => sendCancelRip(agentId, drive))}
                    >
                        Stop
                    </Button>
                </Stack>
            </Stack>
        );
    }
    return (
        <Stack spacing={1}>
            {rip?.state === "failed" && <Alert severity="error">{rip.error}</Alert>}
            {error && <Alert severity="error">{error}</Alert>}
            {rip?.state === "done" && (
                <Alert severity="success">
                    {`Ripped ${rip.files.length} ${rip.files.length === 1 ? "title" : "titles"} (${sizeText(rip.files.reduce((sum, file) => sum + file.sizeBytes, 0))}) to the agent's computer.`}
                </Alert>
            )}
            {rip?.state !== "done" && (
                <Box>
                    <Button variant="contained" onClick={() => run(() => sendRip(agentId, drive))}>
                        {rip?.state === "failed" ? "Rip again" : "Rip"}
                    </Button>
                </Box>
            )}
        </Stack>
    );
};
