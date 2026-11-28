import { createSelector } from "@reduxjs/toolkit";
import type { RootState } from "../../app/store";

export const selectAgents = (root: RootState) => root.rip.state?.agents;

const selectSelectedAgentId = (root: RootState) => root.rip.selectedAgentId;

/** The agent the user picked, as long as it is still linked: a revoked one cannot be worked with. */
export const selectSelectedAgent = createSelector([selectAgents, selectSelectedAgentId], (agents, id) =>
    agents?.find((agent) => agent.id === id && agent.status === "accepted")
);
