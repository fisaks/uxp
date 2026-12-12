import NavigateBeforeIcon from "@mui/icons-material/NavigateBefore";
import NavigateNextIcon from "@mui/icons-material/NavigateNext";
import { Alert, Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import React, { useEffect, useRef, useState } from "react";
import { BROWSER_PLAYBACK_RATES, INLINE_PLAYER_ID } from "@vid/common";
import { Link, useParams } from "react-router-dom";
import { thumbnailUrl } from "../../api/home-video-urls";
import { CastPicker } from "../cast/CastPicker";
import { RateButton } from "../cast/RateButton";
import { ClipBookmarkAdd } from "./ClipBookmarkAdd";
import { ClipBookmarks } from "./ClipBookmarks";
import { ClipFrames } from "./ClipFrames";
import { ClipChapterSkip } from "./ClipChapterSkip";
import { ClipDelete } from "./ClipDelete";
import { ClipForm } from "./ClipForm";
import { ClipPosterMenu } from "./ClipPosterMenu";
import { clipPath } from "./ClipTile";
import { clipName, formatDate } from "./clipFormat";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { ContinueButton } from "../resume/ContinueButton";
import { itemTarget } from "../resume/continueTarget";
import { useGetResumeStateQuery } from "../resume/resume.api";
import { useReportResume } from "../resume/useReportResume";
import { useStreamUrl } from "../video/useStreamUrl";
import { useGetClipsQuery } from "./home-video.api";

// On a phone the buttons are only arrows, so the name of the clip has the room.
const STEP_BUTTON_SX = { minWidth: 0, px: { xs: 0.5, sm: 1.5 } };
const CONTROLS_SX = {
    gap: 1,
    order: { xs: -1, md: 0 },
    flexBasis: { xs: "100%", md: "auto" },
    justifyContent: { xs: "flex-end", md: "flex-start" },
};
const STEP_LABEL_SX = { display: { xs: "none", sm: "inline" } };

export const ClipPage: React.FC = () => {
    const { id = "" } = useParams();
    const { data: clips } = useGetClipsQuery();
    const { url, failed } = useStreamUrl(id);
    const video = useRef<HTMLVideoElement>(null);
    const [rate, setRate] = useState(1);
    // A new clip starts at normal speed.
    useEffect(() => setRate(1), [id]);
    const index = clips?.findIndex((c) => c.id === id) ?? -1;
    const clip = clips?.[index];
    // Where the user is in the clip goes to the resume.
    useReportResume(video, clip?.id, INLINE_PLAYER_ID, Boolean(url));
    const { data: resume } = useGetResumeStateQuery(undefined, { refetchOnMountOrArgChange: true });
    const target = resume && clip && itemTarget(resume, clip.id);

    if (!clips) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;
    if (!clip) return <Alert severity="warning">There is no such clip.</Alert>;
    const previous = clips[index - 1];
    const next = clips[index + 1];

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            {/* The video is the same size for every clip, so the page does not jump when you step to the next one. */}
            {/* On a phone the video stays at the top while the page scrolls, so a tap on a bookmark is seen. */}
            <Box sx={{ bgcolor: "common.black", borderRadius: 1, overflow: "hidden", aspectRatio: "16 / 9", position: { xs: "sticky", sm: "static" }, top: 0, zIndex: 2 }}>
                {failed ? (
                    <Alert severity="error">The video could not be opened.</Alert>
                ) : (
                    url && (
                        <video
                            key={clip.id}
                            ref={video}
                            src={url}
                            poster={thumbnailUrl(clip.id, clip.posterSec)}
                            controls
                            onLoadedMetadata={(event) => {
                                event.currentTarget.playbackRate = rate;
                            }}
                            style={{ display: "block", width: "100%", height: "100%" }}
                        />
                    )
                )}
            </Box>
            <Stack direction="row" alignItems="center" sx={{ my: 1.5, gap: 1, flexWrap: { xs: "wrap", md: "nowrap" } }}>
                <Button
                    component={Link}
                    to={previous ? clipPath(previous.id) : "#"}
                    disabled={!previous}
                    aria-label="Previous"
                    sx={STEP_BUTTON_SX}
                >
                    <NavigateBeforeIcon />
                    <Box component="span" sx={STEP_LABEL_SX}>
                        Previous
                    </Box>
                </Button>
                <Box sx={{ flex: 1, minWidth: 0, textAlign: "center" }}>
                    <Typography variant="subtitle1" noWrap>
                        {clipName(clip)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap component="div">
                        {clip.title && clip.date ? `${formatDate(clip.date)} · ` : ""}
                        {index + 1} of {clips.length}
                    </Typography>
                </Box>
                {/* Below the md breakpoint the buttons have a row of their own above the title, so the title and the arrows have the room. */}
                <Stack direction="row" alignItems="center" sx={CONTROLS_SX}>
                    <RateButton
                        rates={BROWSER_PLAYBACK_RATES}
                        rate={rate}
                        onChange={(value) => {
                            setRate(value);
                            if (video.current) video.current.playbackRate = value;
                        }}
                    />
                    <ClipChapterSkip
                        clip={clip}
                        getPosition={() => video.current?.currentTime ?? 0}
                        onJump={(sec) => {
                            if (!video.current) return;
                            video.current.currentTime = sec;
                            void video.current.play().catch(() => undefined);
                        }}
                    />
                    <ClipPosterMenu clip={clip} getPosition={() => video.current?.currentTime ?? 0} />
                    <ClipBookmarkAdd clip={clip} getPosition={() => video.current?.currentTime ?? 0} />
                    {target && (
                        <ContinueButton
                            target={target}
                            // On a phone the button is only its icon, so the row has the room.
                            label={
                                <Box component="span" sx={STEP_LABEL_SX}>
                                    Continue
                                </Box>
                            }
                            onInline={({ positionSec }) => {
                                if (!video.current) return;
                                video.current.currentTime = positionSec;
                                void video.current.play().catch(() => undefined);
                            }}
                        />
                    )}
                    <CastPicker
                        clipId={clip.id}
                        getPosition={() => video.current?.currentTime ?? 0}
                        onCasting={() => video.current?.pause()}
                        onHandBack={(positionSec) => {
                            if (!video.current) return;
                            video.current.currentTime = positionSec;
                            void video.current.play().catch(() => undefined);
                        }}
                    />
                </Stack>
                <Button component={Link} to={next ? clipPath(next.id) : "#"} disabled={!next} aria-label="Next" sx={STEP_BUTTON_SX}>
                    <Box component="span" sx={STEP_LABEL_SX}>
                        Next
                    </Box>
                    <NavigateNextIcon />
                </Button>
            </Stack>
            <ClipBookmarks
                clip={clip}
                onJump={(sec) => {
                    if (!video.current) return;
                    video.current.currentTime = sec;
                    void video.current.play().catch(() => undefined);
                }}
            />
            <ClipFrames
                clip={clip}
                onJump={(sec) => {
                    if (!video.current) return;
                    video.current.currentTime = sec;
                    void video.current.play().catch(() => undefined);
                }}
            />
            <ClipForm key={clip.id} clip={clip} />
            <ClipDelete clip={clip} />
        </Box>
    );
};
