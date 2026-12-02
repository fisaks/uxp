import type { RootState } from "../../app/store";

export const selectAgents = (root: RootState) => root.rip.state?.agents;
