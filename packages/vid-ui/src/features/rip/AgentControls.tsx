import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Tooltip, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { AgentInfo } from "@vid/common";
import React from "react";
import { useAppSelector } from "../../hooks";
import { sendStopAgent, sendUpdateAgent } from "./ripActions";
import { selectJobs } from "./ripSelectors";
import { useActionError } from "./useActionError";

const UPDATE_HINT = "Looks for a newer version now instead of within 30 minutes. It waits until no rip, conversion or upload is running.";

/** The line under the buttons: what the agent said about its update, or that a newer version is there. Nothing while there is nothing to say. */
const updateText = ({ update, version, latestVersion }: AgentInfo) => {
    switch (update?.state) {
        case "waiting":
            return "Waiting for the work to end, then it updates";
        case "downloading":
            return "Downloading the update";
        case "failed":
            return `The update failed: ${update.error ?? "no reason given"}`;
        default:
            if (latestVersion && latestVersion !== version) {
                return `Update available: version ${latestVersion}`;
            }
            return update?.state === "current" ? "Up to date" : undefined;
    }
};

/** Update now and Stop agent of an online agent. Stop asks first, and says so when the agent is working. */
export const AgentControls: React.FC<{ agent: AgentInfo }> = ({ agent }) => {
    const { id, name, version, latestVersion, drives } = agent;
    const portalContainer = usePortalContainerRef();
    const jobs = useAppSelector(selectJobs);
    const { error, run } = useActionError();
    const [confirmStop, setConfirmStop] = React.useState(false);
    const working =
        drives.some(({ rip }) => rip?.state === "ripping") ||
        (jobs ?? []).some((job) => job.agentId === id && job.items.some(({ state }) => state === "ripping" || state === "converting"));
    const outOfDate = latestVersion !== undefined && latestVersion !== version;
    const text = updateText(agent);
    return (
        <Stack spacing={0.5}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                <Tooltip title={UPDATE_HINT} arrow slotProps={{ popper: { container: portalContainer.current } }}>
                    <Button
                        size="small"
                        variant={outOfDate ? "contained" : "outlined"}
                        onClick={() => run(() => sendUpdateAgent(id))}
                    >
                        Update now
                    </Button>
                </Tooltip>
                <Button
                    size="small"
                    variant="outlined"
                    color="warning"
                    onClick={() => (working ? setConfirmStop(true) : run(() => sendStopAgent(id)))}
                >
                    Stop agent
                </Button>
            </Stack>
            {text && (
                <Typography variant="body2" color={agent.update?.state === "failed" ? "error" : "text.secondary"}>
                    {text}
                </Typography>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            <Dialog open={confirmStop} container={portalContainer.current} onClose={() => setConfirmStop(false)}>
                <DialogTitle>Stop {name}?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        The agent is working. Stopping it ends the rip or conversion that runs. Titles that are saved stay on its computer and
                        go on when it is started again; a title that is half saved starts over. The agent stays linked: start it again on its
                        computer.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmStop(false)}>Cancel</Button>
                    <Button
                        color="warning"
                        onClick={() => {
                            setConfirmStop(false);
                            run(() => sendStopAgent(id));
                        }}
                    >
                        Stop agent
                    </Button>
                </DialogActions>
            </Dialog>
        </Stack>
    );
};
