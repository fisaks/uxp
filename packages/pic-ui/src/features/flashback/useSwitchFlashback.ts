import { useDismissUndo } from "../../common/UndoProvider";
import {
    useCreateFlashbackMutation,
    useDeleteFlashbackMutation,
    useDuplicateFlashbackMutation,
    useOpenFlashbackMutation,
} from "./flashback.api";

/**
 * The requests that change which Flashback is active, or delete one. An Undo on the screen is about the one that was active when it
 * showed, so it is closed first: pressing it after the switch would change another project.
 */
export const useSwitchFlashback = () => {
    const dismiss = useDismissUndo();
    const [open] = useOpenFlashbackMutation();
    const [create] = useCreateFlashbackMutation();
    const [duplicate] = useDuplicateFlashbackMutation();
    const [remove] = useDeleteFlashbackMutation();
    return {
        open: (...args: Parameters<typeof open>) => (dismiss(), open(...args)),
        create: (...args: Parameters<typeof create>) => (dismiss(), create(...args)),
        duplicate: (...args: Parameters<typeof duplicate>) => (dismiss(), duplicate(...args)),
        remove: (...args: Parameters<typeof remove>) => (dismiss(), remove(...args)),
    };
};
