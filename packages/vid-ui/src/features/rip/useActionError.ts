import React from "react";
import { errorText } from "../../api/errorText";

/** Actions of the rip page that show why they were refused where they were pressed: the global notice skips them. */
export const LOCAL_ERROR_ACTIONS = ["disc_rip", "disc_rip_cancel", "rip_job_retry", "rip_item_discard", "rip_item_replace", "rip_item_add_edition", "rip_item_reconvert", "agent_clear_temp", "rip_item_stop_convert"];

/** The reason the last action was refused, and a way to run an action so that it is kept. A new action clears it. */
export const useActionError = () => {
    const [error, setError] = React.useState<string>();
    const run = React.useCallback((call: () => Promise<unknown>) => {
        setError(undefined);
        call().catch((rejected) => setError(errorText(rejected instanceof Error && "error" in rejected ? { error: rejected.error } : rejected)));
    }, []);
    return { error, run, clear: () => setError(undefined) };
};
