import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { createContext, ReactNode, useCallback, useContext, useRef, useState } from "react";
import { FLASHBACK_LABEL } from "./useAddToFlashback";

export type AddTargetChoice = "add" | "new" | null;

const AskContext = createContext<(name: string) => Promise<AddTargetChoice>>(() => Promise.resolve("add"));

/** `ask(name)`: the Flashback photos would go to already has a video. Resolves to "add" (to it anyway), "new" (start another) or null (cancel). */
export const useAskAddTarget = () => useContext(AskContext);

/** Mounted once for the app; shows the question as a dialog. */
export const AddTargetProvider = ({ children }: { children: ReactNode }) => {
    const portalContainer = usePortalContainerRef();
    const [name, setName] = useState<string | null>(null);
    const answer = useRef<((choice: AddTargetChoice) => void) | null>(null);

    const ask = useCallback(
        (flashbackName: string) =>
            new Promise<AddTargetChoice>((resolve) => {
                answer.current?.(null);
                answer.current = resolve;
                setName(flashbackName);
            }),
        []
    );
    const choose = (choice: AddTargetChoice) => {
        setName(null);
        answer.current?.(choice);
        answer.current = null;
    };

    return (
        <AskContext.Provider value={ask}>
            {children}
            <Dialog open={name !== null} onClose={() => choose(null)} container={portalContainer.current}>
                <DialogTitle>“{name}” has a video</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        Adding photos to it makes the video out of date until you render it again. Add to it anyway, or start a new{" "}
                        {FLASHBACK_LABEL}? It will not ask again for an hour.
                    </DialogContentText>
                </DialogContent>
                <DialogActions sx={{ flexWrap: "wrap" }}>
                    <Button color="inherit" onClick={() => choose(null)}>
                        Cancel
                    </Button>
                    <Button onClick={() => choose("add")}>Add to it</Button>
                    <Button variant="contained" autoFocus onClick={() => choose("new")}>
                        New {FLASHBACK_LABEL}
                    </Button>
                </DialogActions>
            </Dialog>
        </AskContext.Provider>
    );
};
