/** `pending` until a user accepts the agent in the UI. Nothing of a pending agent is trusted. `revoked` is final for that key. */
export type AgentStatus = "pending" | "accepted" | "revoked";

/** Sent by an agent on its first start, and again by a pending agent to find out whether it has been accepted. */
export type AgentRegisterRequest = {
    /** The Ed25519 public key: SPKI DER, base64. */
    publicKey: string;
    /** What the user sees in the UI, normally the name of the computer. */
    name: string;
    version: string;
};

export type AgentRegisterResponse = {
    id: string;
    status: AgentStatus;
};

/** An optical drive of an agent. */
export type AgentDrive = {
    /** What eject takes, e.g. `E:`. */
    id: string;
    hasDisc: boolean;
    /** The volume label of the disc. */
    label?: string;
    /** The name a Blu-ray gives itself, when it has one. */
    title?: string;
};

/** An agent as the UI sees it. */
export type AgentInfo = {
    id: string;
    name: string;
    /** sha256 of the public key, hex. The user compares it with the one the agent shows before accepting. */
    fingerprint: string;
    status: AgentStatus;
    version: string;
    /** Has an open, authenticated connection right now. */
    online: boolean;
    /** Epoch milliseconds of the last registration or connection. */
    lastSeen: number;
    /** What the agent last reported. Empty while it is offline. */
    drives: AgentDrive[];
};

export type AgentsState = {
    agents: AgentInfo[];
};

export type AgentParams = {
    id: string;
};

export type AgentEjectParams = AgentParams & {
    /** The `id` of one of the drives of the agent. */
    drive: string;
};

/** The first message of the agent connection (`/agent-ws`): the agent must sign the nonce. */
export type AgentChallengeMessage = {
    type: "challenge";
    /** 32 random bytes, base64. */
    nonce: string;
};

/** The answer: the Ed25519 signature, base64, over `AGENT_AUTH_CONTEXT` + the decoded nonce bytes. */
export type AgentAuthMessage = {
    type: "auth";
    id: string;
    signature: string;
    version: string;
};

/** Sent when the signature is right and again before the token expires. The agent sends the token as `Authorization: Bearer` on the HTTP calls. */
export type AgentTokenMessage = {
    type: "token";
    token: string;
    /** Epoch milliseconds. */
    expiresAt: number;
};

/** Sent by the agent when the connection is up and whenever a drive or a disc changes. */
export type AgentDrivesMessage = {
    type: "drives";
    drives: AgentDrive[];
};

/** Sent to the agent to open the tray of a drive. */
export type AgentEjectMessage = {
    type: "eject";
    drive: string;
};

/** Prefix of what the agent signs, so a signature made for another purpose never passes. */
export const AGENT_AUTH_CONTEXT = "vid-agent-auth\n";
/** Where the agent endpoints live. They are not under `/api` and `/ws-api`, as the proxy that exposes VID to the internet only passes those on. */
export const AGENT_API_PATH = "/agent-api";
export const AGENT_WS_PATH = "/agent-ws";
