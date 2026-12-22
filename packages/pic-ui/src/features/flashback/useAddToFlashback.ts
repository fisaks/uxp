import { useCallback } from "react";
import { useUndo } from "../../common/UndoProvider";
import { useAskAddTarget } from "./AddTargetProvider";
import { addConfirmedFor, confirmAddTo } from "./addTarget";
import { useAddFlashbackPhotosMutation, useLazyGetFlashbacksQuery, useRemoveFlashbackPhotoMutation } from "./flashback.api";
import { useSwitchFlashback } from "./useSwitchFlashback";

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
    const [loadList] = useLazyGetFlashbacksQuery();
    const askTarget = useAskAddTarget();
    const { create } = useSwitchFlashback();

    /** The active Flashback already has a video: ask once (for an hour) whether to add to it or start a new one. False = the user cancelled. */
    const targetOk = useCallback(async (): Promise<boolean> => {
        const active = await loadList()
            .unwrap()
            .then((list) => list.find((f) => f.active))
            .catch(() => undefined); // not knowing is no reason to stop
        if (!active?.vidClipId || addConfirmedFor(active.id)) return true;
        const choice = await askTarget(active.name ?? FLASHBACK_LABEL);
        if (choice === "add") confirmAddTo(active.id);
        else if (choice === "new") await create().unwrap();
        return choice !== null;
    }, [loadList, askTarget, create]);

    return useCallback(
        async (source: number[] | (() => Promise<number[]>)): Promise<number> => {
            try {
                const photoIds = typeof source === "function" ? await source() : source;
                if (!photoIds.length || !(await targetOk())) return 0;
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
        [addPhotos, removePhoto, showUndo, targetOk]
    );
};
