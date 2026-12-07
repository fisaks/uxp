import DeleteIcon from "@mui/icons-material/Delete";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";
import { MovieEdition } from "@vid/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { rejectionText } from "../../api/errorText";
import { useDeleteMovieEditionMutation } from "./movie.api";
import { MOVIE_SECTION_PATHS, MovieSectionCategory } from "./movieSections";

/**
 * The way to delete the edition that is shown, after a confirmation. Its file goes to the trash for 30 days. When it is the default
 * edition the page it is on is gone, so the list of the category is shown; otherwise the page shows the default edition again.
 */
export const EditionDelete: React.FC<{
    edition: MovieEdition;
    isDefault: boolean;
    category: MovieSectionCategory;
    onDeleted: () => void;
}> = ({ edition, isDefault, category, onDeleted }) => {
    const [open, setOpen] = useState(false);
    const [deleteEdition, { isLoading, error, reset }] = useDeleteMovieEditionMutation();
    const navigate = useNavigate();
    const portalContainer = usePortalContainerRef();

    const close = () => {
        setOpen(false);
        reset();
    };
    const confirm = async () => {
        const result = await deleteEdition(edition.id);
        if ("error" in result) return;
        setOpen(false);
        if (isDefault) {
            navigate(MOVIE_SECTION_PATHS[category], { replace: true });
        } else {
            onDeleted();
        }
    };

    return (
        <>
            <Button color="error" size="small" startIcon={<DeleteIcon />} onClick={() => setOpen(true)}>
                Delete edition
            </Button>
            <Dialog open={open} onClose={close} container={portalContainer.current}>
                <DialogTitle>Delete the {edition.label} edition?</DialogTitle>
                <DialogContent>
                    <DialogContentText>The file and its subtitles are kept in the trash for 30 days.</DialogContentText>
                    {error && (
                        <Alert severity="error" sx={{ mt: 2 }}>
                            {rejectionText({ error })}
                        </Alert>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={close} disabled={isLoading}>
                        Cancel
                    </Button>
                    <Button color="error" onClick={() => void confirm()} disabled={isLoading}>
                        Delete
                    </Button>
                </DialogActions>
            </Dialog>
        </>
    );
};
