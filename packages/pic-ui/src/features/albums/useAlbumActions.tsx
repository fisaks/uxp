import { ConfirmDialog } from "@uxp/ui-lib";
import React, { useState } from "react";
import { MenuEntry } from "../../common/ItemMenu";
import { PromptDialog } from "../../common/PromptDialog";
import { useHighlightEntry } from "../highlight/useHighlightEntry";
import { FLASHBACK_LABEL, useAddToFlashback } from "../flashback/useAddToFlashback";
import { useDeleteAlbumMutation, useLazyGetAlbumQuery, useRenameAlbumMutation } from "../timeline/timeline.api";

type Album = { id: number; name: string };

/** Rename / delete of an album: the menu entries for one album plus the dialogs (render `dialogs` once on the page). `onGone` runs after a delete. */
export const useAlbumActions = (onGone?: () => void) => {
    const [renameAlbum] = useRenameAlbumMutation();
    const [deleteAlbum] = useDeleteAlbumMutation();
    const [loadAlbum] = useLazyGetAlbumQuery();
    const addToFlashback = useAddToFlashback();
    const highlightEntry = useHighlightEntry("album");
    const [dialog, setDialog] = useState<{ kind: "rename" | "delete"; album: Album } | null>(null);
    const end = () => setDialog(null);

    const entries = (album: Album): MenuEntry[] => [
        highlightEntry(album.id),
        { label: `Add to ${FLASHBACK_LABEL}`, onClick: () => void addToFlashback(async () => (await loadAlbum(album.id, true).unwrap()).photos.map((p) => p.id)) },
        { label: "Rename", onClick: () => setDialog({ kind: "rename", album }) },
        { label: "Delete", color: "error", onClick: () => setDialog({ kind: "delete", album }) },
    ];

    const dialogs = (
        <>
            {dialog?.kind === "rename" && (
                <PromptDialog
                    title="Rename album"
                    label="Name of the album"
                    initial={dialog.album.name}
                    btnConfirm="Rename"
                    onSubmit={(name) => {
                        const { album } = dialog;
                        end();
                        if (name !== album.name) void renameAlbum({ id: album.id, name });
                    }}
                    onCancel={end}
                />
            )}
            <ConfirmDialog
                open={dialog?.kind === "delete"}
                title="Delete album"
                confirmText={`Delete the album "${dialog?.album.name}"? The photos stay in the library.`}
                btnConfirm="Delete"
                onCancel={end}
                onConfirm={() => {
                    const { album } = dialog!;
                    end();
                    void deleteAlbum(album.id).unwrap().then(() => onGone?.());
                }}
            />
        </>
    );
    return { entries, dialogs };
};
