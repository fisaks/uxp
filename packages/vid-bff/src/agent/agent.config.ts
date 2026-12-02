import path from "path";

const dataDir = process.env.VID_DATA_DIR || undefined;

export const agentConfig = {
    /** The registered agents. Without VID_DATA_DIR they are kept in memory only, so an agent has to be accepted again after a restart. */
    file: dataDir ? path.join(dataDir, "agents.json") : undefined,
    /** The rip jobs: what is ripped, converted and filed. They also hold the episodes that are spoken for. */
    jobsFile: dataDir ? path.join(dataDir, "rip-jobs.json") : undefined,
};

/** How many agents may wait to be accepted, so nobody on the network can fill the list. */
export const MAX_PENDING_AGENTS = 5;
/** A pending agent that has not been heard from for this long is forgotten: 24 hours (86 400 s, 86 400 000 ms). A waiting agent asks again every few seconds, so it stays. */
export const PENDING_EXPIRY_MS = 24 * 60 * 60 * 1000;
/** An agent connection must answer the challenge within this time: 10 s (10 000 ms). */
export const AGENT_AUTH_TIMEOUT_MS = 10 * 1000;
/** A new token is sent on an open connection this often: 1 hour (3 600 s, 3 600 000 ms). Well inside the lifetime of a token. */
export const AGENT_TOKEN_REFRESH_MS = 60 * 60 * 1000;
/** How often an agent connection is pinged: 30 s (30 000 ms). It is closed when the pong does not come within the same time. */
export const AGENT_PING_INTERVAL_MS = 30 * 1000;
