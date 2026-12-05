import type { RootState } from "../../app/store";

export const selectAgents = (root: RootState) => root.rip.state?.agents;

export const selectStartUrl = (root: RootState) => root.rip.state?.startUrl;

export const selectJobs = (root: RootState) => root.rip.state?.jobs;
