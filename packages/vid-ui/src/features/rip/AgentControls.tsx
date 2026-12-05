import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Tooltip, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { AgentInfo } from "@vid/common";
import React from "react";
import { useAppSelector } from "../../hooks";
import { sendStopAgent, sendUpdateAgent } from "./ripActions";
import { selectJobs } from "./ripSelectors";
import { useActionError } from "./useActionError";

const UPDATE_HINT = "Looks for a newer version now instead of within 30 minutes. It waits until no rip, conversion or upload is running.";

/** The line under the buttons: how the update goes, or that a newer version is there, or that the agent is current. Nothing when VID has no build to compare with. */
const updateText = ({ update, version, latestVersion }: AgentInfo) => {
    switch (update?.state) {
        case "waiting":
            return "Waiting for the work to end, then it updates";
        case "downloading":
            return "Downloading the update";
        case "failed":
            return `The update failed: ${update.error ?? "no reason given"}`;
        default:
            if (latestVersion === undefined) {
                return undefined;
            }
            return latestVersion === version ? "Up to date" : `Update available: version ${latestVersion}`;
    }
};

/** The update line of an online agent, with Update now when there is something to update to. */
export const UpdateAgent: React.FC<{ agent: AgentInfo }> = ({ agent }) => {
    const { id, version, latestVersion, update } = agent;
    const portalContainer = usePortalContainerRef();
    const { error, run } = useActionError();
    // Update now is there only when there is something to update to, and not while an update is already on its way.
    const canUpdate = latestVersion !== undefined && latestVersion !== version && update?.state !== "waiting" && update?.state !== "downloading";
    const text = updateText(agent);
    return (
        <Stack spacing={0.5} alignItems="flex-start">
            {text && (
                <Typography variant="body2" color={update?.state === "failed" ? "error" : "text.secondary"}>
                    {text}
                </Typography>
            )}
            {canUpdate && (
                <Tooltip title={UPDATE_HINT} arrow slotProps={{ popper: { container: portalContainer.current } }}>
                    <Button size="small" variant="contained" onClick={() => run(() => sendUpdateAgent(id))}>
                        Update now
                    </Button>
                </Tooltip>
            )}
            {error && <Alert severity="error">{error}</Alert>}
        </Stack>
    );
};

/** Stop agent of an online agent. It asks first, and says so when the agent is working. */
export const StopAgent: React.FC<{ agent: AgentInfo }> = ({ agent }) => {
    const { id, name, drives } = agent;
    const portalContainer = usePortalContainerRef();
    const jobs = useAppSelector(selectJobs);
    const { error, run } = useActionError();
    const [confirmStop, setConfirmStop] = React.useState(false);
    const working =
        drives.some(({ rip }) => rip?.state === "ripping") ||
        (jobs ?? []).some((job) => job.agentId === id && job.items.some(({ state }) => state === "ripping" || state === "converting"));
    return (
        <Stack spacing={0.5} alignItems="flex-start">
            <Button size="small" variant="outlined" color="warning" onClick={() => (working ? setConfirmStop(true) : run(() => sendStopAgent(id)))}>
                Stop agent
            </Button>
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
