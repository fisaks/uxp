import { Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useRef, useState } from "react";

/** Asks for one line of text (replaces window.prompt). Mount it only while it is open, so the field starts from `initial` each time. */
export const PromptDialog = ({
    title,
    label,
    initial = "",
    btnConfirm = "OK",
    onSubmit,
    onCancel,
}: {
    title: string;
    label: string;
    initial?: string;
    btnConfirm?: string;
    onSubmit: (value: string) => void;
    onCancel: () => void;
}) => {
    const portalContainer = usePortalContainerRef();
    const [value, setValue] = useState(initial);
    const input = useRef<HTMLInputElement>(null);
    const text = value.trim();
    const submit = () => text && onSubmit(text);
    return (
        <Dialog open onClose={onCancel} container={portalContainer.current} fullWidth maxWidth="xs"
            // A menu that just closed hands focus back to its button; take it again once the dialog has opened.
            slotProps={{ transition: { onEntered: () => input.current?.focus() } }}
        >
            <DialogTitle>{title}</DialogTitle>
            <DialogContent>
                <TextField
                    autoFocus
                    inputRef={input}
                    fullWidth
                    margin="dense"
                    label={label}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && submit()}
                    onFocus={(e) => e.target.select()}
                />
            </DialogContent>
            <DialogActions>
                <Button color="inherit" onClick={onCancel}>
                    Cancel
                </Button>
                <Button variant="contained" disabled={!text} onClick={submit}>
                    {btnConfirm}
                </Button>
            </DialogActions>
        </Dialog>
    );
};
