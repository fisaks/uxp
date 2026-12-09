import { useEffect, useState } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { selectActiveMovieCopy, selectMovieCopy } from "./movieCopySelectors";
import { movieCopyReceived } from "./movieCopySlice";
import { useRequestMovieCopyMutation, useSetMovieAudioMutation } from "./movie.api";

type Target = { audio: number; stereo: boolean };

type AudioSwitchOptions = {
    /** The film, or the episode. */
    id: string;
    /** Called when the copy is made, just before the track is set, so the place in the film is that of the moment of the switch. */
    beforeSwitch?: () => void;
    /** Called when the copy could not be made or the track could not be set. */
    onFailed?: () => void;
    /** Called just before the track is set to be watched now, so the player starts the film from the beginning. */
    beforeWatchNow?: () => void;
};

/**
 * Switching the audio track of a film needs a copy of it with the track, which takes minutes for a big film. This asks the BFF for the copy,
 * follows how far it is, and sets the track when the copy is made. The film plays on meanwhile, and a second pick is refused until it is done.
 * `stereo` is for a device that cannot play surround sound or Dolby.
 */
export const useAudioSwitch = ({ id, beforeSwitch, onFailed, beforeWatchNow }: AudioSwitchOptions) => {
    const dispatch = useAppDispatch();
    const [requestMovieCopy] = useRequestMovieCopyMutation();
    const [setMovieAudio] = useSetMovieAudioMutation();
    const [target, setTarget] = useState<Target>();
    const [failed, setFailed] = useState(false);
    const copy = useAppSelector((root) => target && selectMovieCopy(root, id, target.audio, target.stereo));
    const active = useAppSelector((root) => selectActiveMovieCopy(root, id));

    const fail = () => {
        setTarget(undefined);
        setFailed(true);
        onFailed?.();
    };

    useEffect(() => {
        if (!target || !copy) return;
        if (copy.status === "failed") fail();
        if (copy.status !== "done") return;
        beforeSwitch?.();
        setMovieAudio({ id, audio: target.audio })
            .unwrap()
            .then(() => setTarget(undefined))
            .catch(fail);
    }, [copy?.status]);

    // Another film or episode has nothing to do with the pick.
    useEffect(() => {
        setTarget(undefined);
        setFailed(false);
    }, [id]);

    const start = (audio: number, stereo: boolean) => {
        if (target) return;
        setFailed(false);
        setTarget({ audio, stereo });
        requestMovieCopy({ id, audio, stereo })
            .unwrap()
            .then((state) => dispatch(movieCopyReceived(state)))
            .catch(fail);
    };

    // The track is set before its copy is made: the player then loads the stream of the copy as it is written, from the beginning.
    const watchNow = () => {
        if (!target) return;
        beforeWatchNow?.();
        setMovieAudio({ id, audio: target.audio })
            .unwrap()
            .then(() => setTarget(undefined))
            .catch(fail);
    };

    return {
        /** Asks for the track; nothing happens while an earlier pick is not done. */
        start,
        /** Plays the picked track now, from the beginning, without waiting for the copy. It cannot be seeked until the copy is made. */
        watchNow,
        /** The track that is made, or undefined when no pick is under way. */
        pending: target?.audio,
        /** How much of the copy is made, 0 to 100, or undefined when it is not known or waits in the queue. */
        percent: copy?.status === "copying" || copy?.status === "indexing" ? copy.percent : undefined,
        /** True when the last pick could not be made. */
        failed,
        /** A copy of this film that is made for any reason, e.g. prepared from the menu or asked for on another device. It does not switch the track. */
        background: active,
    };
};
