import EventIcon from "@mui/icons-material/Event";
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { PhotoGrid } from "../selection/PhotoGrid";
import { BarAction } from "../selection/SelectionActionBar";
import { useGetGuessedPhotosQuery, useSetPhotoDateMutation } from "../timeline/timeline.api";

/** Asks for the day. Mount it only while it is open, so the field starts empty each time. */
const DateDialog = ({ count, saving, onSave, onCancel }: { count: number; saving: boolean; onSave: (date: string) => void; onCancel: () => void }) => {
    const portalContainer = usePortalContainerRef();
    const [date, setDate] = useState("");
    return (
        <Dialog open onClose={onCancel} container={portalContainer.current} fullWidth maxWidth="xs">
            <DialogTitle>Set the date of {count} {count === 1 ? "photo" : "photos"}</DialogTitle>
            <DialogContent>
                <TextField autoFocus fullWidth margin="dense" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </DialogContent>
            <DialogActions>
                <Button color="inherit" onClick={onCancel}>
                    Cancel
                </Button>
                <Button variant="contained" disabled={!date || saving} onClick={() => onSave(date)}>
                    Set date
                </Button>
            </DialogActions>
        </Dialog>
    );
};

/** The photos whose date is a guess (file time). Select some and give them a day; the date is kept in the database, the files are not touched. */
export const GuessedDates = () => {
    const { data, isLoading, isError } = useGetGuessedPhotosQuery();
    const [setPhotoDate, { isLoading: saving, isError: saveFailed }] = useSetPhotoDateMutation();
    // The photos waiting for a day; `done` clears the selection once the date is saved.
    const [dating, setDating] = useState<{ ids: number[]; done: () => void } | null>(null);

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The photos could not be loaded</Alert>}
            {saveFailed && <Alert severity="error">The date could not be saved</Alert>}
            {data && !data.length && <Alert severity="success">No photo has a guessed date.</Alert>}
            {data && (
                <PhotoGrid
                    photos={data}
                    header={{ title: "Guessed dates", subtitle: data.length ? `${data.length} photos need a date` : undefined, backTo: "/library" }}
                    extraActions={(ids, done) => ({
                        hide: ["tag", "album", "favorite", "flashback"], // this page is for dating; the bar must fit on a phone
                        visible: (
                            <BarAction label="Set date" icon={<EventIcon />} disabled={!ids.length} onClick={() => setDating({ ids, done })} />
                        ),
                    })}
                />
            )}
            {dating && (
                <DateDialog
                    count={dating.ids.length}
                    saving={saving}
                    onCancel={() => setDating(null)}
                    onSave={(date) => {
                        const target = dating;
                        void setPhotoDate({ ids: target.ids, date })
                            .unwrap()
                            .then(() => {
                                target.done();
                                setDating(null);
                            });
                    }}
                />
            )}
        </Box>
    );
};
