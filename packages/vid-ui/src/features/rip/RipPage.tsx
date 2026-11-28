import { Box, Button, Card, CardContent, Chip, Stack, Typography } from "@mui/material";
import { selectCurrentUser } from "@uxp/ui-lib";
import { AgentDrive, AgentInfo } from "@vid/common";
import React from "react";
import { VideoAppBrowserWebSocketManager } from "../../app/VideoBrowserWebSocketManager";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { agentSelected } from "./ripSlice";
import { selectAgents, selectSelectedAgent } from "./ripSelectors";

/** The answer of the BFF is not used: it pushes the new state of the agents to every subscriber, this page included. */
const sendAgentAction = (action: "agent_accept" | "agent_revoke", id: string) =>
    VideoAppBrowserWebSocketManager.getInstance().sendMessage({ action, payload: { id } });

const sendEject = (id: string, drive: string) => VideoAppBrowserWebSocketManager.getInstance().sendMessage({ action: "agent_eject", payload: { id, drive } });

/** The title of a Blu-ray if it has one, else the label of the disc. */
const discText = ({ hasDisc, title, label }: AgentDrive) => (hasDisc ? title || label || "Disc" : "No disc");

/** The first 20 digits of the fingerprint in upper case, in groups of four: what the agent shows on its own computer (Short in the agent's identity.go, keep them the same). */
const fingerprintText = (fingerprint: string) =>
    fingerprint
        .slice(0, 20)
        .toUpperCase()
        .match(/.{4}/g)
        ?.join(" ") ?? fingerprint;

const lastSeenText = (lastSeen: number) => new Date(lastSeen).toLocaleString();

const AgentCard: React.FC<{ agent: AgentInfo; selected: boolean; isAdmin: boolean }> = ({ agent, selected, isAdmin }) => {
    const dispatch = useAppDispatch();
    const { id, name, fingerprint, status, version, online, lastSeen, drives } = agent;
    return (
        <Card variant="outlined" sx={selected ? { borderColor: "primary.main", borderWidth: 2 } : undefined}>
            <CardContent>
                <Stack spacing={1}>
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                        <Typography variant="h6">{name}</Typography>
                        {status === "accepted" && <Chip size="small" color={online ? "success" : "default"} label={online ? "Online" : "Offline"} />}
                        {status === "pending" && <Chip size="small" color="warning" label="Waiting for you" />}
                        {status === "revoked" && <Chip size="small" color="error" label="Revoked" />}
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                        Version {version} · last seen {lastSeenText(lastSeen)}
                    </Typography>
                    <Box>
                        <Typography variant="caption" color="text.secondary">
                            Fingerprint
                        </Typography>
                        <Typography sx={{ fontFamily: "monospace", wordBreak: "break-all" }}>{fingerprintText(fingerprint)}</Typography>
                    </Box>
                    {online &&
                        drives.map((drive) => (
                            <Stack key={drive.id} direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                                <Typography>
                                    {drive.id} {discText(drive)}
                                </Typography>
                                <Button size="small" onClick={() => sendEject(id, drive.id)}>
                                    Eject
                                </Button>
                            </Stack>
                        ))}
                    {status === "pending" && (
                        <Typography variant="body2">Accept only if this is the fingerprint the agent shows on its own computer.</Typography>
                    )}
                    <Stack direction="row" spacing={1}>
                        {status === "accepted" && (
                            <Button variant={selected ? "contained" : "outlined"} disabled={selected} onClick={() => dispatch(agentSelected(id))}>
                                {selected ? "Selected" : "Select"}
                            </Button>
                        )}
                        {status === "pending" && isAdmin && (
                            <Button variant="contained" onClick={() => sendAgentAction("agent_accept", id)}>
                                Accept
                            </Button>
                        )}
                        {status !== "revoked" && isAdmin && (
                            <Button color="error" onClick={() => sendAgentAction("agent_revoke", id)}>
                                {status === "pending" ? "Reject" : "Revoke"}
                            </Button>
                        )}
                    </Stack>
                </Stack>
            </CardContent>
        </Card>
    );
};

/** The computers that rip discs for VID: link a new one, pick the one to work with. */
export const RipPage: React.FC = () => {
    const agents = useAppSelector(selectAgents);
    const selected = useAppSelector(selectSelectedAgent);
    const isAdmin = useAppSelector(selectCurrentUser)?.roles.includes("admin") ?? false;
    // A pending agent is the first thing to see, then the ones that are linked.
    const order = { pending: 0, accepted: 1, revoked: 2 };
    const sorted = agents && [...agents].sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Stack spacing={1.5}>
                {sorted && sorted.length === 0 && (
                    <Typography color="text.secondary">
                        No computer has linked yet. Start the rip agent on a computer: it shows up here and waits for you to accept it.
                    </Typography>
                )}
                {sorted?.map((agent) => (
                    <AgentCard key={agent.id} agent={agent} selected={agent.id === selected?.id} isAdmin={isAdmin} />
                ))}
            </Stack>
        </Box>
    );
};
