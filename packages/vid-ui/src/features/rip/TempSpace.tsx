import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack, Typography } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import { AgentTempInfo } from "@vid/common";
import React from "react";
import { sizeText } from "./DiscIdentityBlock";
import { sendClearTemp } from "./ripActions";
import { useActionError } from "./useActionError";

/** What the temp folder of the agent takes and has free, and the files it still has for titles VID has let go of, with a way to delete them. */
export const TempSpace: React.FC<{ agentId: string; temp: AgentTempInfo }> = ({ agentId, temp }) => {
    const portalContainer = usePortalContainerRef();
    const { error, run } = useActionError();
    const [confirm, setConfirm] = React.useState(false);
    const { count, bytes } = temp.leftovers;
    return (
        <Stack spacing={0.5}>
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap">
                <Typography variant="body2" color="text.secondary">
                    Temp space: {sizeText(temp.usedBytes)} used · {sizeText(temp.freeBytes)} free
                    {count > 0 && ` · ${count} left over (${sizeText(bytes)})`}
                </Typography>
                {count > 0 && (
                    <Button size="small" variant="outlined" color="error" onClick={() => setConfirm(true)}>
                        Clear left-over files
                    </Button>
                )}
            </Stack>
            {error && <Alert severity="error">{error}</Alert>}
            <Dialog open={confirm} container={portalContainer.current} onClose={() => setConfirm(false)}>
                <DialogTitle>Clear left-over files?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {count} {count === 1 ? "title" : "titles"} ({sizeText(bytes)}) on the agent's computer belong to no ripped disc in
                        VID any more, for example an item that was discarded while the agent was offline. They are deleted. Ripped titles
                        that are still in the list above are not touched.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirm(false)}>Cancel</Button>
                    <Button
                        color="error"
                        onClick={() => {
                            setConfirm(false);
                            run(() => sendClearTemp(agentId));
                        }}
                    >
                        Delete
                    </Button>
                </DialogActions>
            </Dialog>
        </Stack>
    );
};
