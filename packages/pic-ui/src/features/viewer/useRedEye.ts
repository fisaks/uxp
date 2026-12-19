import { PhotoRefusal, RedEyeStrength } from "@pic/common";
import { mapApiErrorsToMessageString } from "@uxp/ui-lib";
import { useCallback } from "react";
import { useAddRedEyeMutation, useRemoveRedEyeMutation } from "../timeline/timeline.api";

const REFUSALS: Record<PhotoRefusal, string> = {
    NO_RED_EYE: "No red eye found there. Zoom in and tap in the red of the eye.",
};

/** Red-eye fixes of the viewer. The file is not changed, only how the photo is shown. */
export const useRedEye = () => {
    const [add] = useAddRedEyeMutation();
    const [remove] = useRemoveRedEyeMutation();

    /** Fixes the eye at a tap (fractions of the shown photo) with the given strength. The viewer's bar has the Undo (not the shared snackbar: that holds one action for a few seconds). Returns null, or the text to show when it could not be done. */
    const fix = useCallback(
        async (id: number, x: number, y: number, strength: RedEyeStrength, r?: number): Promise<string | null> => {
            try {
                await add({ id, x, y, strength, r }).unwrap();
                return null;
            } catch (error) {
                return mapApiErrorsToMessageString(error, { UNPROCESSABLE: (params) => REFUSALS[params?.reason as PhotoRefusal] ?? "That cannot be fixed." });
            }
        },
        [add],
    );

    /** Takes back the last fix; can be repeated until none is left. */
    const undoLast = useCallback((id: number) => remove({ id, all: false }).unwrap(), [remove]);

    const removeAll = useCallback((id: number) => remove({ id, all: true }).unwrap(), [remove]);

    return { fix, undoLast, removeAll };
};
