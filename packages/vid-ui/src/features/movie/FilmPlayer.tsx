import FullscreenIcon from "@mui/icons-material/Fullscreen";
import { Alert, Box, Button, IconButton, Stack, Typography } from "@mui/material";
import { BROWSER_PLAYBACK_RATES, INLINE_PLAYER_ID, MovieItem } from "@vid/common";
import React, { forwardRef, useEffect, useRef, useState } from "react";
import { useAppSelector } from "../../hooks";
import { selectSubtitleRevision } from "../subtitle/subtitleSelectors";
import { RateButton } from "../cast/RateButton";
import { SubtitleButton } from "../cast/SubtitleButton";
import { fullscreenFrameSx, toggleFullscreen } from "../video/fullscreen";
import { SubtitleTracks } from "../video/SubtitleTracks";
import { useStreamUrl } from "../video/useStreamUrl";
import { useSubtitleTracks } from "../video/useSubtitleTracks";
import { AudioButton, AudioSwitchHint } from "./AudioButton";
import { filmStreamUrl, playsAc3, posterUrl } from "./movieUrls";
import { useAudioSwitch } from "./useAudioSwitch";
import { useReportResume } from "../resume/useReportResume";
import { Resume } from "./resume.type";
import { useCopySwap } from "./useCopySwap";

/** Seconds the countdown to the next episode runs before it starts. */
const NEXT_COUNTDOWN_SEC = 8;

/** The film or episode in a 16:9 player of the page, which starts at `startAt` seconds when it is given, with the speed button and, when the film has them, the subtitle button and the audio button. It makes the link to the stream when it opens, and starts playing. */
export const FilmPlayer = forwardRef<HTMLVideoElement, { item: MovieItem; resume?: boolean; startAt?: number; next?: { label: string; onPlay: () => void } }>(({ item, resume: remember = true, startAt, next }, video) => {
    const revision = useAppSelector((root) => selectSubtitleRevision(root, item.id));
    const [rate, setRate] = useState(1);
    const { url: streamLink, failed } = useStreamUrl(item.id);
    const { audio } = item;
    const [resume, setResume] = useState<Resume>();
    // The start position counts for the first load of an item only, not for the loads after a pick of audio or when the finished copy is ready.
    const started = useRef<string>();
    const frame = useRef<HTMLDivElement>(null);
    // The browser plays the first audio track of a file and cannot switch, so the BFF streams a copy with the picked track.
    const url = streamLink && filmStreamUrl(streamLink, audio);
    const videoRef = video as React.RefObject<HTMLVideoElement>;
    // The film plays on while the copy with the picked track is made, and loads it from the place it has reached then.
    const audioSwitch = useAudioSwitch({
        id: item.id,
        beforeSwitch: () => {
            const element = videoRef.current;
            setResume(element ? { time: element.currentTime, playing: !element.paused } : undefined);
        },
        onFailed: () => setResume(undefined),
        beforeWatchNow: () => setResume(undefined),
    });
    // A copy that is still being written plays at once but cannot be seeked; the finished one is loaded when it is made.
    const { src, copying, ready } = useCopySwap(url, videoRef, setResume);
    // The film starts with the subtitle it keeps, and a pick here, in the buttons or the menu of the video, is kept for the next time.
    const subtitles = useSubtitleTracks(videoRef, item.id, item.subtitle, src);
    // Where the user is goes to the resume, unless the player only serves to check something, as when a subtitle is synced.
    useReportResume(videoRef, item.id, INLINE_PLAYER_ID, remember && Boolean(src), item.durationSeconds);
    // Seconds left to the next episode once this one has ended, or nothing while it plays or when the countdown is cancelled.
    const [countdown, setCountdown] = useState<number>();
    const onPlayNext = useRef(next?.onPlay);
    onPlayNext.current = next?.onPlay;
    useEffect(() => {
        if (countdown === undefined) return;
        if (countdown <= 0) {
            setCountdown(undefined);
            onPlayNext.current?.();
            return;
        }
        const timer = window.setTimeout(() => setCountdown(countdown - 1), 1000);
        return () => window.clearTimeout(timer);
    }, [countdown]);

    return (
        <Box sx={{ mb: 2 }}>
            <Box ref={frame} sx={{ position: "relative", bgcolor: "common.black", borderRadius: 1, overflow: "hidden", aspectRatio: "16 / 9", ...fullscreenFrameSx }}>
                {failed ? (
                    <Alert severity="error">The video could not be opened.</Alert>
                ) : (
                    src && (
                        <video
                            key={item.id}
                            ref={video}
                            src={src}
                            poster={item.hasPoster ? posterUrl(item.id) : undefined}
                            controls
                            autoPlay={resume?.playing ?? true}
                            controlsList="nofullscreen"
                            playsInline
                            onEnded={() => next && setCountdown(NEXT_COUNTDOWN_SEC)}
                            onPlay={() => setCountdown(undefined)}
                            onLoadedMetadata={(event) => {
                                event.currentTarget.playbackRate = rate;
                                subtitles.sync();
                                if (resume) {
                                    event.currentTarget.currentTime = resume.time;
                                    setResume(undefined);
                                } else if (startAt && started.current !== item.id) event.currentTarget.currentTime = startAt;
                                started.current = item.id;
                            }}
                            style={{ display: "block", width: "100%", height: "100%", objectFit: "contain" }}
                        >
                            <SubtitleTracks id={item.id} subtitles={item.subtitles} active={item.subtitle} revision={revision} />
                        </video>
                    )
                )}
                {next && countdown !== undefined && (
                    <Stack
                        direction="row"
                        alignItems="center"
                        gap={1}
                        sx={{ position: "absolute", right: 8, bottom: 56, bgcolor: "rgba(0,0,0,0.75)", color: "common.white", borderRadius: 1, px: 1.5, py: 0.5 }}
                    >
                        <Typography variant="body2">
                            Next: {next.label} in {countdown}
                        </Typography>
                        <Button size="small" color="inherit" onClick={() => setCountdown(undefined)}>
                            Cancel
                        </Button>
                    </Stack>
                )}
            </Box>
            <Stack alignItems="flex-end" sx={{ mt: 0.5 }}>
                <AudioSwitchHint tracks={item.audioTracks} pending={audioSwitch.pending} percent={audioSwitch.percent} failed={audioSwitch.failed} background={audioSwitch.background} onWatchNow={audioSwitch.watchNow} onCancel={audioSwitch.cancellable ? audioSwitch.cancel : undefined} />
                {copying && (
                    <Typography variant="caption" color="text.secondary">
                        {ready ? "Ready: pause or seek once to switch" : "Preparing the file, seeking works when it is done"}
                    </Typography>
                )}
            </Stack>
            <Stack direction="row" justifyContent="flex-end" alignItems="center" flexWrap="wrap">
                {item.subtitles.length > 0 && (
                    <SubtitleButton subtitles={item.subtitles} selected={subtitles.subtitle} onChange={subtitles.show} />
                )}
                {item.audioTracks.length > 1 && (
                    <AudioButton
                        compact
                        tracks={item.audioTracks}
                        selected={audio}
                        pending={audioSwitch.pending}
                        percent={audioSwitch.percent}
                        onChange={(index) => index !== audio && audioSwitch.start(index, !playsAc3())}
                    />
                )}
                <IconButton aria-label="Full screen" onClick={() => void toggleFullscreen(frame.current)}>
                    <FullscreenIcon />
                </IconButton>
                <RateButton
                    rates={BROWSER_PLAYBACK_RATES}
                    rate={rate}
                    onChange={(value) => {
                        setRate(value);
                        if (videoRef.current) videoRef.current.playbackRate = value;
                    }}
                />
            </Stack>
        </Box>
    );
});
FilmPlayer.displayName = "FilmPlayer";
