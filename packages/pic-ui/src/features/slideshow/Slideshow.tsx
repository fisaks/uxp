import CloseIcon from "@mui/icons-material/Close";
import PauseIcon from "@mui/icons-material/Pause";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import RepeatIcon from "@mui/icons-material/Repeat";
import ShuffleIcon from "@mui/icons-material/Shuffle";
import ReplayIcon from "@mui/icons-material/Replay";
import SkipNextIcon from "@mui/icons-material/SkipNext";
import SkipPreviousIcon from "@mui/icons-material/SkipPrevious";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CastIcon from "@mui/icons-material/Cast";
import CastConnectedIcon from "@mui/icons-material/CastConnected";
import FullscreenIcon from "@mui/icons-material/Fullscreen";
import FullscreenExitIcon from "@mui/icons-material/FullscreenExit";
import SubtitlesOutlinedIcon from "@mui/icons-material/SubtitlesOutlined";
import { Box, Dialog, Menu, MenuItem, ToggleButton, ToggleButtonGroup, Typography } from "@mui/material";
import { CastSlideshowState, TimelinePhoto } from "@pic/common";
import { ErrorCodeMessageMap, mapApiErrorsToMessageString, TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useCastCommandMutation, useCastSettingsMutation, useLazyGetCastDevicesQuery, useStartCastMutation } from "../cast/cast.api";
import { selectCastShows } from "../cast/castSelectors";
import { useAppSelector } from "../../hooks";
import { useGetPhotoInfoQuery } from "../timeline/timeline.api";
import { previewUrl } from "../viewer/PhotoStage";
import { EFFECTS, kenBurnsVars, layerAnimation } from "./slideEffects";
import { INTERVALS, SlideshowSettings, useSlideshowSettings } from "./useSlideshowSettings";

const CONTROLS_HIDE_MS = 3500;
const CAST_ERRORS: ErrorCodeMessageMap = {
    SERVICE_NOT_CONFIGURED: "Casting is not set up on the server (PIC_PUBLIC_BASE_URL).",
    UNREACHABLE: (params) => `Could not reach ${params?.device ?? "the Chromecast"}.`,
    NOT_FOUND: "The Chromecast is gone or the slideshow has ended.",
};
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

const shuffled = (list: number[]) => {
    const result = [...list];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
};
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** The order the photos are played in: indexes into the list, the first one the start photo, the rest in list order or shuffled. */
const playOrder = (length: number, start: number, shuffle: boolean) => {
    const rest = [...range(start + 1, length), ...range(0, start)];
    return [start, ...(shuffle ? shuffled(rest) : rest)];
};

/** Date, and the caption when there is one, in the bottom left corner. */
const CaptionOverlay = ({ photo }: { photo: TimelinePhoto }) => {
    const { data } = useGetPhotoInfoQuery(photo.id);
    return (
        <Box
            sx={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                p: 2,
                pb: { xs: 18, sm: 12 },
                color: "common.white",
                background: "linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.65))",
                pointerEvents: "none",
            }}
        >
            {data?.caption && (
                <Typography variant="h6" sx={{ whiteSpace: "pre-wrap" }}>
                    {data.caption}
                </Typography>
            )}
            <Typography variant="body2" sx={{ opacity: 0.8 }}>
                {new Date(photo.takenAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}
            </Typography>
        </Box>
    );
};

type Props = {
    photos: TimelinePhoto[];
    /** Where in `photos` it starts. */
    startIndex: number;
    onClose: () => void;
    /** Takes over a show that already runs on a device: `photos` are in its play order, and the page follows it. */
    attach?: CastSlideshowState;
};

/** Full screen slideshow of a list of photos: plays the previews (up to 3840 px) one after the other with a cross fade. */
export const Slideshow = ({ photos, startIndex, onClose, attach }: Props) => {
    const portalContainer = usePortalContainerRef();
    const [settings, change] = useSlideshowSettings();
    const [order, setOrder] = useState(() => (attach ? range(0, photos.length) : playOrder(photos.length, startIndex, settings.shuffle)));
    const [pos, setPos] = useState(attach ? Math.min(attach.pos, photos.length - 1) : 0);
    const [playing, setPlaying] = useState(true);
    const [ended, setEnded] = useState(false);
    const [loadedId, setLoadedId] = useState<number>();
    const [controls, setControls] = useState(true);
    const [activity, setActivity] = useState(0);
    const [effectAnchor, setEffectAnchor] = useState<HTMLElement | null>(null);
    const [castAnchor, setCastAnchor] = useState<HTMLElement | null>(null);
    const [castDeviceId, setCastDeviceId] = useState<string | undefined>(attach?.deviceId);
    const [castError, setCastError] = useState<string>();
    const [loadDevices, devices] = useLazyGetCastDevicesQuery();
    const [startCast] = useStartCastMutation();
    const [castCommand] = useCastCommandMutation();
    const [castSettings] = useCastSettingsMutation();
    const castShow = useAppSelector(selectCastShows).find((show) => show.deviceId === castDeviceId);
    const casting = !!castShow && !castShow.error;
    const direction = useRef<1 | -1>(1); // which way the last step went, for the slide

    const photo: TimelinePhoto | undefined = photos[order[pos]];
    const previousPhoto = useRef<TimelinePhoto>();
    const shown = useRef<TimelinePhoto>();
    if (photo && shown.current?.id !== photo.id) {
        previousPhoto.current = shown.current;
        shown.current = photo;
    }

    // The device runs the show: this page follows it, and the buttons go to the device.
    const castPos = castShow?.pos;
    useEffect(() => {
        if (casting && castPos !== undefined) setPos(castPos);
    }, [casting, castPos]);
    // A show that is gone (stopped from here, or the device left): the page goes on by itself, with the reason if there was one.
    useEffect(() => {
        if (castDeviceId && !castShow) setCastDeviceId(undefined);
        else if (castShow?.error) {
            setCastError(`Casting to ${castShow.deviceName} ended: ${castShow.error}`);
            setCastDeviceId(undefined);
        }
    }, [castDeviceId, castShow]);
    const sendCast = useCallback(
        (action: "play" | "pause" | "next" | "previous" | "restart" | "stop") => {
            if (castDeviceId) void castCommand({ deviceId: castDeviceId, action }).unwrap().catch((e) => setCastError(mapApiErrorsToMessageString(e, CAST_ERRORS)));
        },
        [castDeviceId, castCommand]
    );
    // A show taken over has its own interval and repeat: the page shows those.
    useEffect(() => {
        if (attach) change({ interval: attach.intervalSec as SlideshowSettings["interval"], loop: attach.loop });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    // Interval and repeat changed while casting go to the device.
    useEffect(() => {
        if (casting && castDeviceId) void castSettings({ deviceId: castDeviceId, intervalSec: settings.interval, loop: settings.loop });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [settings.interval, settings.loop]);
    const startCasting = (deviceId: string) => {
        setCastAnchor(null);
        setCastError(undefined);
        void startCast({ deviceIds: [deviceId], photoIds: order.map((i) => photos[i].id), start: pos, intervalSec: settings.interval, loop: settings.loop })
            .unwrap()
            .then(() => setCastDeviceId(deviceId))
            .catch((e) => setCastError(mapApiErrorsToMessageString(e, CAST_ERRORS)));
    };
    // The browser itself in full screen (like F11). Only allowed from a click or key, so the show asks for it when it starts from one.
    const [browserFull, setBrowserFull] = useState(!!document.fullscreenElement);
    function toggleFullscreen() {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
        else document.documentElement.requestFullscreen().catch(() => undefined);
    }
    useEffect(() => {
        const onChange = () => setBrowserFull(!!document.fullscreenElement);
        document.addEventListener("fullscreenchange", onChange);
        if (!attach && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => undefined);
        return () => {
            document.removeEventListener("fullscreenchange", onChange);
            if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
        };
    }, []);
    // Closing the page leaves the show on the device: the bar at the bottom of every page controls it.
    const close = onClose;

    const atEnd = pos + 1 >= order.length;
    const next = useCallback(() => {
        if (casting) return sendCast("next");
        direction.current = 1;
        if (!atEnd) return setPos(pos + 1);
        if (settings.loop) return setPos(0);
        setPlaying(false);
        setEnded(true);
    }, [casting, sendCast, atEnd, pos, settings.loop]);
    const previous = useCallback(() => {
        if (casting) return sendCast("previous");
        direction.current = -1;
        setEnded(false);
        if (pos > 0) setPos(pos - 1);
        else if (settings.loop) setPos(order.length - 1);
    }, [casting, sendCast, pos, order.length, settings.loop]);
    const restart = useCallback(() => {
        if (casting) return sendCast("restart");
        direction.current = -1;
        setEnded(false);
        setPlaying(true);
        setPos(0);
    }, [casting, sendCast]);
    const togglePlay = useCallback(() => {
        if (casting) return sendCast(castShow?.playing ? "pause" : "play");
        if (ended) {
            setEnded(false);
            setPos(0);
        }
        setPlaying((p) => !p);
    }, [casting, sendCast, castShow?.playing, ended]);

    // The timer starts once the photo on screen has loaded, so a slow picture is not skipped. It goes by the photo's id: a preloaded
    // picture can finish loading before any effect of the new photo has run, and a flag that was reset then would never come back.
    const loaded = !!photo && loadedId === photo.id;
    useEffect(() => {
        if (!playing || !loaded || casting) return;
        const timer = window.setTimeout(next, settings.interval * 1000);
        return () => window.clearTimeout(timer);
    }, [playing, loaded, casting, next, settings.interval]);
    // The next two pictures load in the background.
    useEffect(() => {
        [1, 2].forEach((n) => {
            const p = photos[order[pos + n]];
            if (p) new Image().src = previewUrl(p);
        });
    }, [photos, order, pos]);

    // Keep the screen on while playing (where the browser allows it); a hidden page gives the lock up, so it is asked for again.
    useEffect(() => {
        if (!playing || !navigator.wakeLock) return;
        let lock: WakeLockSentinel | undefined;
        let stopped = false;
        const acquire = () => {
            if (document.visibilityState !== "visible") return;
            navigator.wakeLock
                .request("screen")
                .then((l) => {
                    if (stopped) void l.release();
                    else lock = l;
                })
                .catch(() => undefined);
        };
        acquire();
        document.addEventListener("visibilitychange", acquire);
        return () => {
            stopped = true;
            document.removeEventListener("visibilitychange", acquire);
            void lock?.release();
        };
    }, [playing]);

    // Controls fade after a few seconds without a move or tap.
    useEffect(() => {
        setControls(true);
        if (effectAnchor) return; // they stay while the effect menu is open
        const timer = window.setTimeout(() => setControls(false), CONTROLS_HIDE_MS);
        return () => window.clearTimeout(timer);
    }, [activity, effectAnchor]);

    // The viewer under the slideshow listens to the keys too: this one is heard first (capture) and keeps them to itself.
    const toggleShuffle = () => {
        if (casting) return; // the device has its order
        const shuffle = !settings.shuffle;
        change({ shuffle });
        // The photo on screen stays, the rest is ordered again.
        setOrder(playOrder(photos.length, order[pos], shuffle));
        setPos(0);
    };
    const menuOpen = !!effectAnchor;
    const keys = useRef({ restart, next, previous, togglePlay, onClose: close, toggleShuffle, change, settings, menuOpen, toggleFullscreen });
    keys.current = { restart, next, previous, togglePlay, onClose: close, toggleShuffle, change, settings, menuOpen, toggleFullscreen };
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const k = keys.current;
            if (e.ctrlKey || e.metaKey || e.altKey || k.menuOpen) return; // an open menu has the keys (Esc closes it)
            const handlers: Record<string, () => void> = {
                Escape: k.onClose,
                " ": k.togglePlay,
                Home: k.restart,
                ArrowRight: k.next,
                ArrowLeft: k.previous,
                s: k.toggleShuffle,
                f: k.toggleFullscreen,
                r: () => k.change({ loop: !k.settings.loop }),
                c: () => k.change({ captions: !k.settings.captions }),
                e: () => k.change({ effect: EFFECTS[(EFFECTS.findIndex((f) => f.id === k.settings.effect) + 1) % EFFECTS.length].id }),
                ...Object.fromEntries(INTERVALS.map((seconds, i) => [String(i + 1), () => k.change({ interval: seconds })])),
            };
            const handler = handlers[e.key] ?? handlers[e.key.toLowerCase()]; // named keys as they are, letters with Caps Lock too
            if (!handler) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            handler();
            setActivity((a) => a + 1);
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, []);

    // Reduced motion (an accessibility setting of the device) means no effect, whatever was chosen.
    const effect = reducedMotion() ? "none" : settings.effect;
    const fade = { opacity: controls ? 1 : 0, pointerEvents: controls ? "auto" : "none", transition: "opacity 0.25s" } as const;
    const imgStyle = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", userSelect: "none" } as const;
    const white = { color: "common.white" };

    return (
        <Dialog
            fullScreen
            open
            disableEnforceFocus
            disableEscapeKeyDown
            container={portalContainer.current}
            onClose={close}
            PaperProps={{ sx: { bgcolor: "common.black", overflow: "hidden" } }}
        >
            <Box
                sx={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", cursor: controls ? "default" : "none" }}
                onPointerMove={() => setActivity((a) => a + 1)}
                onClick={() => (controls ? setControls(false) : setActivity((a) => a + 1))}
            >
                {previousPhoto.current && (
                    <Box
                        component="img"
                        key={`before-${previousPhoto.current.id}`}
                        src={previewUrl(previousPhoto.current)}
                        alt=""
                        draggable={false}
                        style={{ ...imgStyle, ...kenBurnsVars(previousPhoto.current.id) }}
                        sx={layerAnimation(effect, "outgoing", direction.current, settings.interval, loaded, playing, true)}
                    />
                )}
                {photo && (
                    <Box
                        component="img"
                        key={photo.id}
                        src={previewUrl(photo)}
                        alt=""
                        draggable={false}
                        onLoad={() => setLoadedId(photo.id)}
                        style={{ ...imgStyle, ...kenBurnsVars(photo.id) }}
                        sx={layerAnimation(effect, "incoming", direction.current, settings.interval, loaded, playing, !!previousPhoto.current)}
                    />
                )}
                {ended && (
                    <Typography variant="h5" sx={{ ...white, position: "absolute", top: "45%", width: "100%", textAlign: "center" }}>
                        The end
                    </Typography>
                )}
                {settings.captions && photo && <CaptionOverlay photo={photo} />}
                <Box
                    sx={{ position: "absolute", top: 0, left: 0, right: 0, display: "flex", alignItems: "center", p: 1, background: "linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0))", ...fade }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <TooltipIconButton tooltip="Close (Esc)" tooltipPortal={portalContainer} sx={white} onClick={close}>
                        <CloseIcon />
                    </TooltipIconButton>
                    <Box sx={{ flex: 1 }} />
                    {(castError || casting) && (
                        <Typography variant="body2" sx={{ ...white, mr: 2 }}>
                            {castError ?? `Casting to ${castShow?.deviceName}`}
                        </Typography>
                    )}
                    <Typography variant="body2" sx={white}>
                        {pos + 1} / {order.length}
                    </Typography>
                </Box>
                <Box
                    sx={{
                        position: "absolute",
                        bottom: 0,
                        left: 0,
                        right: 0,
                        display: "flex",
                        // Phone: two rows, what moves through the photos above what shapes the show. Wide screens: one row.
                        flexDirection: { xs: "column", md: "row" },
                        justifyContent: "center",
                        alignItems: "center",
                        gap: { xs: 0.5, md: 2 },
                        p: 1,
                        pb: "calc(8px + env(safe-area-inset-bottom))",
                        background: "linear-gradient(rgba(0,0,0,0), rgba(0,0,0,0.6))",
                        ...fade,
                    }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <TooltipIconButton tooltip="Start again from the first photo (Home)" tooltipPortal={portalContainer} sx={white} onClick={restart}>
                            <ReplayIcon />
                        </TooltipIconButton>
                        <TooltipIconButton tooltip="Previous (←)" tooltipPortal={portalContainer} sx={white} onClick={previous}>
                            <SkipPreviousIcon />
                        </TooltipIconButton>
                        <TooltipIconButton tooltip={(casting ? castShow?.playing : playing) ? "Pause (Space)" : "Play (Space)"} tooltipPortal={portalContainer} sx={white} onClick={togglePlay}>
                            {(casting ? castShow?.playing : playing) ? <PauseIcon fontSize="large" /> : <PlayArrowIcon fontSize="large" />}
                        </TooltipIconButton>
                        <TooltipIconButton tooltip="Next (→)" tooltipPortal={portalContainer} sx={white} onClick={next}>
                            <SkipNextIcon />
                        </TooltipIconButton>
                        <TooltipIconButton tooltip={browserFull ? "Leave full screen (F)" : "Full screen (F)"} tooltipPortal={portalContainer} sx={white} onClick={toggleFullscreen}>
                            {browserFull ? <FullscreenExitIcon /> : <FullscreenIcon />}
                        </TooltipIconButton>
                        <TooltipIconButton
                            tooltip="Cast to a Chromecast"
                            tooltipPortal={portalContainer}
                            sx={white}
                            onClick={(e) => {
                                void loadDevices();
                                setCastAnchor(e.currentTarget);
                            }}
                        >
                            {casting ? <CastConnectedIcon color="primary" /> : <CastIcon />}
                        </TooltipIconButton>
                    </Box>
                    <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 0.5, sm: 1 } }}>
                        <ToggleButtonGroup
                            exclusive
                            size="small"
                            value={settings.interval}
                            onChange={(_e, value) => value && change({ interval: value })}
                            aria-label="Seconds per photo"
                        >
                            {INTERVALS.map((s, i) => (
                                <ToggleButton key={s} value={s} title={`${s} seconds per photo (${i + 1})`} sx={{
                                        ...white,
                                        px: { xs: 1, sm: 1.5 },
                                        "&.Mui-selected, &.Mui-selected:hover": { bgcolor: "primary.main", color: "primary.contrastText", fontWeight: 700 },
                                    }}>
                                    {s} s
                                </ToggleButton>
                            ))}
                        </ToggleButtonGroup>
                        <TooltipIconButton tooltip="Effect (E)" tooltipPortal={portalContainer} sx={white} onClick={(e) => setEffectAnchor(e.currentTarget)}>
                            <AutoAwesomeIcon color={settings.effect === "none" ? "inherit" : "primary"} />
                        </TooltipIconButton>
                        <TooltipIconButton tooltip={casting ? "Shuffle is set when the cast starts" : "Shuffle (S)"} tooltipPortal={portalContainer} sx={{ ...white, opacity: casting ? 0.4 : 1 }} onClick={toggleShuffle}>
                            <ShuffleIcon color={settings.shuffle ? "primary" : "inherit"} />
                        </TooltipIconButton>
                        <TooltipIconButton tooltip="Start again at the end (R)" tooltipPortal={portalContainer} sx={white} onClick={() => change({ loop: !settings.loop })}>
                            <RepeatIcon color={settings.loop ? "primary" : "inherit"} />
                        </TooltipIconButton>
                        <TooltipIconButton tooltip="Caption and date (C)" tooltipPortal={portalContainer} sx={white} onClick={() => change({ captions: !settings.captions })}>
                            <SubtitlesOutlinedIcon color={settings.captions ? "primary" : "inherit"} />
                        </TooltipIconButton>
                    </Box>
                    <Menu anchorEl={castAnchor} open={!!castAnchor} onClose={() => setCastAnchor(null)} container={portalContainer.current}>
                        {casting && (
                            <MenuItem
                                onClick={() => {
                                    setCastAnchor(null);
                                    sendCast("stop");
                                }}
                            >
                                Stop casting
                            </MenuItem>
                        )}
                        {devices.isFetching && <MenuItem disabled>Looking for Chromecasts…</MenuItem>}
                        {!devices.isFetching && devices.data && !devices.data.configured && <MenuItem disabled>Casting is not set up on the server</MenuItem>}
                        {!devices.isFetching && devices.data?.configured && devices.data.devices.length === 0 && <MenuItem disabled>No Chromecast found</MenuItem>}
                        {devices.data?.devices.map((d) => (
                            <MenuItem key={d.id} selected={d.id === castDeviceId} onClick={() => startCasting(d.id)}>
                                {d.name}
                            </MenuItem>
                        ))}
                    </Menu>
                    <Menu anchorEl={effectAnchor} open={!!effectAnchor} onClose={() => setEffectAnchor(null)} container={portalContainer.current}>
                        {EFFECTS.map((f) => (
                            <MenuItem
                                key={f.id}
                                selected={settings.effect === f.id}
                                onClick={() => {
                                    change({ effect: f.id });
                                    setEffectAnchor(null);
                                }}
                            >
                                {f.label}
                            </MenuItem>
                        ))}
                    </Menu>
                </Box>
            </Box>
        </Dialog>
    );
};
