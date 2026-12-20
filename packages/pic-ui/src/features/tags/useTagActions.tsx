import { PhotoTag } from "@pic/common";
import { ConfirmDialog } from "@uxp/ui-lib";
import React, { useState } from "react";
import { MenuEntry } from "../../common/ItemMenu";
import { PromptDialog } from "../../common/PromptDialog";
import { useHighlightEntry } from "../highlight/useHighlightEntry";
import { FLASHBACK_LABEL, useAddToFlashback } from "../flashback/useAddToFlashback";
import { useDeleteTagMutation, useGetTagsQuery, useLazyGetTaggedPhotosQuery, useMergeTagMutation, useRenameTagMutation } from "../timeline/timeline.api";

type Dialog = { kind: "rename" | "delete"; tag: PhotoTag } | { kind: "merge"; tag: PhotoTag; target: PhotoTag };

/**
 * Rename / merge / delete of a tag: the menu entries for one tag plus the dialogs they open (render `dialogs` once on the page).
 * `onGone` runs after the tag no longer exists (merged or deleted), e.g. to leave its page.
 */
export const useTagActions = (onGone?: () => void) => {
    const { data: tags } = useGetTagsQuery();
    const [renameTag] = useRenameTagMutation();
    const [deleteTag] = useDeleteTagMutation();
    const [mergeTag] = useMergeTagMutation();
    const [loadTagged] = useLazyGetTaggedPhotosQuery();
    const addToFlashback = useAddToFlashback();
    const highlightEntry = useHighlightEntry("tag");
    const [dialog, setDialog] = useState<Dialog | null>(null);
    const end = () => setDialog(null);

    const rename = async (tag: PhotoTag, name: string) => {
        end();
        if (name === tag.name) return;
        // Another tag already has the name (case does not matter): offer to merge into it.
        const same = tags?.find((t) => t.id !== tag.id && t.name.toLowerCase() === name.toLowerCase());
        if (same) setDialog({ kind: "merge", tag, target: same });
        else await renameTag({ id: tag.id, name });
    };

    const entries = (tag: PhotoTag): MenuEntry[] => {
        const others = tags?.filter((t) => t.id !== tag.id) ?? [];
        return [
            highlightEntry(tag.id),
            { label: `Add to ${FLASHBACK_LABEL}`, onClick: () => void addToFlashback(async () => (await loadTagged(tag.id, true).unwrap()).photos.map((p) => p.id)) },
            { label: "Rename", onClick: () => setDialog({ kind: "rename", tag }) },
            {
                label: "Merge into…",
                disabled: !others.length,
                children: others.map((t) => ({ label: `${t.name} (${t.count})`, onClick: () => setDialog({ kind: "merge", tag, target: t }) })),
            },
            { label: "Delete", color: "error", onClick: () => setDialog({ kind: "delete", tag }) },
        ];
    };

    const dialogs = (
        <>
            {dialog?.kind === "rename" && (
                <PromptDialog
                    title="Rename tag"
                    label="Name of the tag"
                    initial={dialog.tag.name}
                    btnConfirm="Rename"
                    onSubmit={(name) => void rename(dialog.tag, name)}
                    onCancel={end}
                />
            )}
            <ConfirmDialog
                open={dialog?.kind === "delete"}
                title="Delete tag"
                confirmText={`Delete the tag "${dialog?.tag.name}"? It is taken off its photos; the photos stay in the library.`}
                btnConfirm="Delete"
                onCancel={end}
                onConfirm={() => {
                    const tag = dialog!.tag;
                    end();
                    void deleteTag(tag.id).unwrap().then(() => onGone?.());
                }}
            />
            <ConfirmDialog
                open={dialog?.kind === "merge"}
                title="Merge tags"
                confirmText={
                    dialog?.kind === "merge"
                        ? `Merge "${dialog.tag.name}" into "${dialog.target.name}"? The photos get the tag "${dialog.target.name}" and "${dialog.tag.name}" is deleted.`
                        : ""
                }
                btnConfirm="Merge"
                onCancel={end}
                onConfirm={() => {
                    if (dialog?.kind !== "merge") return;
                    const { tag, target } = dialog;
                    end();
                    void mergeTag({ id: tag.id, targetId: target.id }).unwrap().then(() => onGone?.());
                }}
            />
        </>
    );
    return { entries, dialogs };
};
