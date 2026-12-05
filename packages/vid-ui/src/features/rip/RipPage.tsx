import {
    Box,
    Button,
    Card,
    CardContent,
    Chip,
    Dialog,
    DialogActions,
    DialogContent,
    DialogContentText,
    DialogTitle,
    Stack,
    Tooltip,
    Typography,
} from "@mui/material";
import { selectCurrentUser, usePortalContainerRef } from "@uxp/ui-lib";
import { AGENT_START_URL, AgentInfo } from "@vid/common";
import React from "react";
import { useAppSelector } from "../../hooks";
import { apiUrl } from "../../api/home-video-api";
import { StopAgent, UpdateAgent } from "./AgentControls";
import { DriveSection } from "./DriveSection";
import { RipJobs } from "./RipJobs";
import { TempSpace } from "./TempSpace";
import { sendAgentAction } from "./ripActions";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { selectAgents } from "./ripSelectors";

/** The first 20 digits of the fingerprint in upper case, in groups of four: what the agent shows on its own computer (Short in the agent's identity.go, keep them the same). */
const fingerprintText = (fingerprint: string) => fingerprint.slice(0, 20).toUpperCase().match(/.{4}/g)?.join(" ") ?? fingerprint;

const START_AGENT_HINT =
    "Starts the agent on this computer. Windows only, and only if the installer has been run here; nothing happens otherwise.";

const lastSeenText = (lastSeen: number) => new Date(lastSeen).toLocaleString();

const AgentCard: React.FC<{ agent: AgentInfo; isAdmin: boolean }> = ({ agent, isAdmin }) => {
    const { id, name, fingerprint, status, version, online, lastSeen, drives, lastSeries, temp } = agent;
    const portalContainer = usePortalContainerRef();
    const [confirmRevoke, setConfirmRevoke] = React.useState(false);
    return (
        <Card variant="outlined">
            <CardContent>
                <Stack spacing={1}>
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" flexWrap="wrap" useFlexGap>
                        <Typography variant="h6">{name}</Typography>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                            {status === "accepted" && (
                                <Chip size="small" color={online ? "success" : "default"} label={online ? "Online" : "Offline"} />
                            )}
                            {status === "pending" && <Chip size="small" color="warning" label="Waiting for you" />}
                            {status === "revoked" && <Chip size="small" color="error" label="Revoked" />}
                            {status === "revoked" && isAdmin && (
                                <Button size="small" variant="outlined" color="error" onClick={() => sendAgentAction("agent_remove", id)}>
                                    Remove
                                </Button>
                            )}
                            {status !== "revoked" && isAdmin && (
                                <Button size="small" variant="outlined" color="error" onClick={() => setConfirmRevoke(true)}>
                                    {status === "pending" ? "Reject" : "Revoke"}
                                </Button>
                            )}
                        </Stack>
                    </Stack>
                    {online && status === "accepted" && <StopAgent agent={agent} />}
                    <Typography variant="body2" color="text.secondary">
                        Version {version} · last seen {lastSeenText(lastSeen)}
                    </Typography>
                    {online && status === "accepted" && <UpdateAgent agent={agent} />}
                    {status === "pending" && (
                        <>
                            <Box>
                                <Typography variant="caption" color="text.secondary">
                                    Fingerprint
                                </Typography>
                                <Typography sx={{ fontFamily: "monospace", wordBreak: "break-all" }}>
                                    {fingerprintText(fingerprint)}
                                </Typography>
                            </Box>
                            <Typography variant="body2">
                                Accept only if this is the fingerprint the agent shows on its own computer.
                            </Typography>
                            {isAdmin && (
                                <Box>
                                    <Button variant="contained" onClick={() => sendAgentAction("agent_accept", id)}>
                                        Accept
                                    </Button>
                                </Box>
                            )}
                        </>
                    )}
                    {online && temp && <TempSpace agentId={id} temp={temp} />}
                    {online && drives.map((drive) => <DriveSection key={drive.id} agentId={id} drive={drive} lastSeries={lastSeries} />)}
                </Stack>
            </CardContent>
            <Dialog open={confirmRevoke} container={portalContainer.current} onClose={() => setConfirmRevoke(false)}>
                <DialogTitle>{status === "pending" ? `Reject ${name}?` : `Revoke ${name}?`}</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        {status === "pending"
                            ? "The agent is not linked and cannot rip for VID."
                            : "The agent can no longer rip for VID. It has to be linked and accepted again to work."}
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirmRevoke(false)}>Cancel</Button>
                    <Button
                        color="error"
                        onClick={() => {
                            setConfirmRevoke(false);
                            sendAgentAction("agent_revoke", id);
                        }}
                    >
                        {status === "pending" ? "Reject" : "Revoke"}
                    </Button>
                </DialogActions>
            </Dialog>
        </Card>
    );
};

/** The computers that rip discs for VID: link a new one, and rip a disc step by step on each. */
export const RipPage: React.FC = () => {
    const portalContainer = usePortalContainerRef();
    const agents = useAppSelector(selectAgents);
    const isAdmin = useAppSelector(selectCurrentUser)?.roles.includes("admin") ?? false;
    // A pending agent is the first thing to see, then the ones that are linked.
    const order = { pending: 0, accepted: 1, revoked: 2 };
    const sorted = agents && [...agents].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Stack spacing={1.5}>
                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                    <Typography color="text.secondary">
                        {sorted && sorted.length === 0
                            ? "No computer has linked yet. Install the rip agent on a Windows computer: it shows up here and waits for you to accept it."
                            : "To add a computer, install the rip agent on it."}
                    </Typography>
                    <Stack direction="row" spacing={1} flexShrink={0}>
                        {/* Opens the agent on THIS computer, if the installer ran here. The page cannot tell whether that worked: the agent card shows it. */}
                        <Tooltip title={START_AGENT_HINT} arrow slotProps={{ popper: { container: portalContainer.current } }}>
                            <Button size="small" variant="outlined" component="a" href={AGENT_START_URL}>
                                Start agent
                            </Button>
                        </Tooltip>
                        <Button size="small" variant="outlined" component="a" href={apiUrl("agent-installer")} download>
                            Download installer
                        </Button>
                    </Stack>
                </Stack>
                {sorted?.map((agent) => <AgentCard key={agent.id} agent={agent} isAdmin={isAdmin} />)}
                <RipJobs />
            </Stack>
        </Box>
    );
};
