import DeleteForeverOutlinedIcon from "@mui/icons-material/DeleteForeverOutlined";
import RestoreFromTrashOutlinedIcon from "@mui/icons-material/RestoreFromTrashOutlined";
import { Alert, Box, CircularProgress } from "@mui/material";
import { TrashContent } from "@pic/common";
import { ConfirmDialog } from "@uxp/ui-lib";
import React, { useState } from "react";
import { PhotoGrid } from "../selection/PhotoGrid";
import { BarAction } from "../selection/SelectionActionBar";
import { useGetTrashQuery, usePurgePhotosMutation, useRestorePhotosMutation } from "../timeline/timeline.api";

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long the Trash keeps its photos, and when the oldest one goes. */
const subtitle = ({ photos, retentionDays }: TrashContent): string => {
    if (!retentionDays) return `${photos.length} photos · not deleted automatically`;
    const oldest = photos[photos.length - 1]; // the list is newest first
    const daysLeft = Math.max(0, Math.ceil(retentionDays - (Date.now() - new Date(oldest.deletedAt).getTime()) / DAY_MS));
    return `${photos.length} photos · deleted for good after ${retentionDays} days, the oldest in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`;
};

/** The photos that were deleted: bring them back, or delete them for good. */
export const TrashPage = () => {
    const { data, isLoading, isError } = useGetTrashQuery();
    const [restore] = useRestorePhotosMutation();
    const [purge] = usePurgePhotosMutation();
    // The photos waiting for the "delete for good" answer; `done` clears the selection once they are gone.
    const [deleting, setDeleting] = useState<{ ids: number[]; done?: () => void } | null>(null);

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The Trash could not be loaded</Alert>}
            {data && !data.photos.length && <Alert severity="info">The Trash is empty.</Alert>}
            {data && (
                <PhotoGrid
                    inTrash
                    photos={data.photos}
                    header={{
                        title: "Trash",
                        subtitle: data.photos.length ? subtitle(data) : undefined,
                        backTo: "/library",
                        menu: data.photos.length ? [{ label: "Empty the Trash", color: "error", onClick: () => setDeleting({ ids: data.photos.map((p) => p.id) }) }] : undefined,
                    }}
                    extraActions={(ids, done) => ({
                        hide: ["tag", "album", "favorite", "delete", "rotate", "flashback"], // a trashed photo can only be restored or deleted for good
                        visible: (
                            <>
                                <BarAction
                                    label="Restore"
                                    icon={<RestoreFromTrashOutlinedIcon />}
                                    disabled={!ids.length}
                                    onClick={() => void restore({ photoIds: ids }).unwrap().then(done)}
                                />
                                <BarAction
                                    label="Delete now"
                                    icon={<DeleteForeverOutlinedIcon />}
                                    color="error"
                                    disabled={!ids.length}
                                    onClick={() => setDeleting({ ids, done })}
                                />
                            </>
                        ),
                    })}
                />
            )}
            <ConfirmDialog
                open={!!deleting}
                title="Delete for good"
                confirmText={`Delete ${deleting?.ids.length} ${deleting?.ids.length === 1 ? "photo" : "photos"} for good? The files are removed from the library folder. This cannot be undone.`}
                btnConfirm="Delete"
                onCancel={() => setDeleting(null)}
                onConfirm={() => {
                    const target = deleting!;
                    setDeleting(null);
                    void purge({ photoIds: target.ids }).unwrap().then(() => target.done?.());
                }}
            />
        </Box>
    );
};
