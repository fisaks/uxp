import { TrashImpact } from "@pic/common";
import { ConfirmDialog } from "@uxp/ui-lib";
import React, { ReactNode, useState } from "react";
import { useUndo } from "../../common/UndoProvider";
import { useGetTrashImpactMutation, useRestorePhotosMutation, useTrashPhotosMutation } from "../timeline/timeline.api";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "2 are in an album, 1 has a tag, 1 is a favorite" for the photos that are used somewhere. */
const impactText = (total: number, { inAlbum, tagged, favorite }: TrashImpact): string => {
    if (!inAlbum && !tagged && !favorite) return "";
    const subject = (n: number) => (total === 1 ? "It" : `${n} of them`);
    const parts = [
        inAlbum && `${subject(inAlbum)} ${total === 1 ? "is" : inAlbum === 1 ? "is" : "are"} in an album`,
        tagged && `${subject(tagged)} ${total === 1 || tagged === 1 ? "has" : "have"} a tag`,
        favorite && `${subject(favorite)} ${total === 1 || favorite === 1 ? "is" : "are"} a favorite of someone`,
    ].filter(Boolean);
    return parts.join(". ") + ". They leave the albums, tags and favorites while they are in the Trash, and are back if you restore them.";
};

/**
 * Moves photos to the Trash. Photos that are in an album, have a tag or are somebody's favorite ask first; others go at once.
 * Either way Undo brings them back. Render `dialog` somewhere in the component.
 */
export const useMoveToTrash = (
    /** Always ask, also for a photo that is used nowhere, and say this in the question (a page where Trash can be mistaken for something else). */
    alwaysAsk?: string
): { moveToTrash: (ids: number[], done?: () => void) => Promise<void>; dialog: ReactNode } => {
    const [getImpact] = useGetTrashImpactMutation();
    const [trashPhotos] = useTrashPhotosMutation();
    const [restorePhotos] = useRestorePhotosMutation();
    const showUndo = useUndo();
    const [asking, setAsking] = useState<{ ids: number[]; impact: TrashImpact; done?: () => void } | null>(null);

    const run = async (ids: number[], done?: () => void) => {
        await trashPhotos({ photoIds: ids }).unwrap();
        done?.();
        showUndo(`Moved ${ids.length} to the Trash`, () => restorePhotos({ photoIds: ids }).unwrap());
    };

    const moveToTrash = async (ids: number[], done?: () => void) => {
        const impact = await getImpact({ photoIds: ids }).unwrap();
        if (alwaysAsk || impact.inAlbum || impact.tagged || impact.favorite) setAsking({ ids, impact, done });
        else await run(ids, done);
    };

    const dialog = (
        <ConfirmDialog
            open={!!asking}
            title="Move to the Trash"
            confirmText={asking ? `Move ${plural(asking.ids.length, "photo", "photos")} to the Trash? ${[alwaysAsk, impactText(asking.ids.length, asking.impact)].filter(Boolean).join(" ")}` : ""}
            btnConfirm="Move to the Trash"
            onCancel={() => setAsking(null)}
            onConfirm={() => {
                const target = asking!;
                setAsking(null);
                void run(target.ids, target.done);
            }}
        />
    );
    return { moveToTrash, dialog };
};
