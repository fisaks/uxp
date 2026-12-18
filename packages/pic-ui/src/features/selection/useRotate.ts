import { useCallback } from "react";
import { useUndo } from "../../common/UndoProvider";
import { useRotatePhotosMutation } from "../timeline/timeline.api";

/** Turns photos and offers Undo, which turns them back. The file is not changed, only how the photo is shown. */
export const useRotate = () => {
    const [rotatePhotos] = useRotatePhotosMutation();
    const showUndo = useUndo();
    return useCallback(
        async (photoIds: number[], angle: 90 | -90 | 180) => {
            await rotatePhotos({ photoIds, angle }).unwrap();
            const what = angle === 90 ? "right" : angle === -90 ? "left" : "half a turn";
            showUndo(`Turned ${photoIds.length === 1 ? "1 photo" : `${photoIds.length} photos`} ${what}`, () =>
                rotatePhotos({ photoIds, angle: angle === 180 ? 180 : (-angle as 90 | -90) }).unwrap(),
            );
        },
        [rotatePhotos, showUndo],
    );
};
