import { useCallback } from "react";
import { useUndo } from "../../common/UndoProvider";
import { useAddFlashbackPhotosMutation, useRemoveFlashbackPhotoMutation } from "./flashback.api";

/** What the page calls Flashback; one place, the name is not final. */
export const FLASHBACK_LABEL = "Flashback";

const plural = (n: number) => (n === 1 ? "1 photo" : `${n} photos`);

/**
 * Adds photos to the Flashback workbench and says so with an Undo (which takes out just the ones that were added now).
 * `add` takes the ids, or a function that fetches them (an album, a day); it resolves to the number added, 0 when nothing was.
 */
export const useAddToFlashback = () => {
    const [addPhotos] = useAddFlashbackPhotosMutation();
    const [removePhoto] = useRemoveFlashbackPhotoMutation();
    const showUndo = useUndo();

    return useCallback(
        async (source: number[] | (() => Promise<number[]>)): Promise<number> => {
            try {
                const photoIds = typeof source === "function" ? await source() : source;
                if (!photoIds.length) return 0;
                const { flashbackName, added, alreadyThere, skipped, addedPhotoIds } = await addPhotos({ photoIds }).unwrap();
                const notes = [alreadyThere && `${alreadyThere} already there`, skipped && `${skipped} skipped`].filter(Boolean).join(", ");
                const message = added
                    ? `Added ${plural(added)} to ${flashbackName}${notes ? ` (${notes})` : ""}`
                    : `Nothing added to ${flashbackName}${notes ? ` (${notes})` : ""}`;
                showUndo(message, async () => {
                    for (const id of addedPhotoIds) await removePhoto(id).unwrap();
                });
                return added;
            } catch {
                showUndo(`Could not add to ${FLASHBACK_LABEL}`, () => undefined);
                return 0;
            }
        },
        [addPhotos, removePhoto, showUndo]
    );
};
