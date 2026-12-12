import UploadIcon from "@mui/icons-material/Upload";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import PlayCircleOutlineIcon from "@mui/icons-material/PlayCircleOutline";
import { Box, ButtonBase, Paper, Typography } from "@mui/material";
import React from "react";
import { Link } from "react-router-dom";
import { HomeVideoClip, MovieItem } from "@vid/common";
import { thumbnailUrl } from "../../api/home-video-urls";
import { CHROMECASTS_PATH, MENU_ITEMS, playerPath, UPLOAD_PATH } from "../../menu";
import { useAppSelector } from "../../hooks";
import { PLAYER_TAB_ID } from "../browser-player/browserPlayerLink";
import { useCast } from "../cast/useCast";
import { selectChromecasts } from "../chromecast/chromecastSelectors";
import { useGetCastGroupsQuery } from "../cast-group/castGroup.api";
import { useGetPlaylistsQuery } from "../playlist/playlist.api";
import { useGetClipsQuery } from "../home-video/home-video.api";
import { isUnlabelled } from "../home-video/clipFormat";
import { selectAgents } from "../rip/ripSelectors";
import { selectSubtitleDownloads } from "../subtitle/subtitleSelectors";
import { selectUploads } from "../upload/uploadSelectors";
import { useVideos } from "../video/useVideos";
import { useGetMovieItemsQuery } from "../movie/movie.api";
import { posterUrl } from "../movie/movieUrls";
import { selectActiveMovieCopies } from "../movie/movieCopySelectors";
import { useRecentlyAdded } from "../movie/recentlyAdded";
import { groupSeries } from "../movie/series";
import { Mosaic } from "../shared/Mosaic";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { SYSTEM_POLL_MS, useGetSystemQuery } from "../system/system.api";
import { bytesText, diskLevel } from "../system/systemFormat";
import { useContinueItems } from "../resume/useContinueItems";
import { ScanLibrary } from "./ScanLibrary";

const MOSAIC_CLIPS = 4;

/** Poster frames of clips spread over the whole timeline, so the tile shows the years and not only the first ones. */
const spreadPosters = (clips: HomeVideoClip[]): string[] => {
    const step = clips.length / MOSAIC_CLIPS;
    const spread = clips.length < MOSAIC_CLIPS ? clips : Array.from({ length: MOSAIC_CLIPS }, (_, i) => clips[Math.floor(i * step)]);
    return spread.map((clip) => thumbnailUrl(clip.id, clip.posterSec));
};

type TileProps = {
    to: string;
    icon: React.ReactElement;
    title: string;
    /** Lines of live information, the first one the most important. */
    lines: (string | undefined)[];
    picture?: React.ReactNode;
    /** The first line may take three lines, as a title of a film does, instead of being cut at one. */
    wrapFirst?: boolean;
};

const Tile: React.FC<TileProps> = ({ to, icon, title, lines, picture, wrapFirst }) => (
    <Paper variant="outlined" sx={{
        overflow: "hidden",
        borderRadius: { xs: 2, sm: 3 },
        transition: "box-shadow 0.2s, border-color 0.2s",
        "@media (hover: hover)": { "&:hover": { boxShadow: 4, borderColor: "primary.main" } },
    }}>
        <ButtonBase
            component={Link}
            to={to}
            sx={{ display: "flex", alignItems: "stretch", width: "100%", height: "100%", minHeight: 112, p: 1.5, gap: 0.5, textAlign: "left" }}
        >
            <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 0.5 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "primary.main" }}>
                    {icon}
                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                        {title}
                    </Typography>
                </Box>
                <Box>
                    {lines.filter(Boolean).map((line, index) => (
                        <Typography
                            key={index}
                            variant="body2"
                            color={index === 0 ? "text.primary" : "text.secondary"}
                            noWrap={!(wrapFirst && index === 0)}
                            sx={wrapFirst && index === 0 ? { display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" } : undefined}
                        >
                            {line}
                        </Typography>
                    ))}
                </Box>
            </Box>
            {picture && <Box sx={{ display: { xs: "none", sm: "block" }, flexShrink: 0, alignSelf: "center" }}>{picture}</Box>}
        </ButtonBase>
    </Paper>
);

const filmPosters = (items: MovieItem[]) =>
    items
        .filter((i) => i.hasPoster)
        .slice(0, MOSAIC_CLIPS)
        .map((i) => posterUrl(i.id));

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** The tiles of the places of the app, each with what is in it. */
export const HomePage: React.FC = () => {
    const { data: clips } = useGetClipsQuery();
    const findVideo = useVideos();
    const homeVideos = MENU_ITEMS[0];
    const chromecastsTile = MENU_ITEMS[1];
    const playlistsTile = MENU_ITEMS[2];
    const groupsTile = MENU_ITEMS[3];
    const moviesTile = MENU_ITEMS[4];
    const kidsTile = MENU_ITEMS[5];
    const tvTile = MENU_ITEMS[6];
    const ripTile = MENU_ITEMS[7];
    const subtitlesTile = MENU_ITEMS[8];
    const continueTile = MENU_ITEMS[9];
    const recentTile = MENU_ITEMS[10];
    const copiesTile = MENU_ITEMS[11];
    const systemTile = MENU_ITEMS[12];
    const { data: system, isError: systemUnreachable } = useGetSystemQuery(undefined, { pollingInterval: SYSTEM_POLL_MS });
    const mediaDisk = system?.disks.find((d) => d.id === "media");
    const systemProblems = system && [
        ...system.disks.filter((d) => diskLevel(d) !== "ok").map((d) => (d.available ? `${d.id} disk is nearly full` : `${d.id} disk cannot be read`)),
        !system.ffmpegAvailable || !system.ffprobeAvailable ? "ffmpeg or ffprobe is missing" : undefined,
    ].filter(Boolean);
    const activeCopies = useAppSelector(selectActiveMovieCopies);
    const copiesMaking = activeCopies.filter((c) => c.status !== "queued").length;
    const copiesWaiting = activeCopies.length - copiesMaking;
    const recent = useRecentlyAdded();
    const continueItems = useContinueItems();
    const latest = continueItems?.[0];
    const subtitleDownloads = useAppSelector(selectSubtitleDownloads);
    const subtitlesWaiting = subtitleDownloads?.downloads.filter((d) => d.state === "queued" || d.state === "waiting-for-quota").length;
    const subtitlesAttention = subtitleDownloads?.downloads.filter((d) => d.state === "needs-attention" || d.state === "failed").length;
    const subtitlesInfo = subtitleDownloads?.enabled ? [subtitlesWaiting ? `${subtitlesWaiting} waiting` : undefined, subtitlesAttention ? `${subtitlesAttention} need a look` : undefined].filter(Boolean).join(" · ") : undefined;
    const agents = useAppSelector(selectAgents);
    const pendingAgents = agents?.filter((a) => a.status === "pending").length;
    const onlineAgents = agents?.filter((a) => a.status === "accepted" && a.online).length;
    const ripInfo = agents && [`${onlineAgents} online`, pendingAgents ? `${pendingAgents} waiting to be accepted` : undefined].filter(Boolean).join(" · ");
    const { data: movies } = useGetMovieItemsQuery("movies");
    const { data: kids } = useGetMovieItemsQuery("kids");
    const { data: tv } = useGetMovieItemsQuery("tv");
    const tvSeries = tv && groupSeries(tv);
    const { data: castGroups } = useGetCastGroupsQuery();
    const { data: playlists } = useGetPlaylistsQuery();
    // The first clip of some playlists, so the tile shows what is in them.
    const playlistPosters = [
        ...new Set(playlists?.map((p) => findVideo(p.clipIds[0])?.imageUrl).filter((url): url is string => !!url)),
    ].slice(0, MOSAIC_CLIPS);
    const chromecasts = useAppSelector(selectChromecasts)?.devices;
    const casting = chromecasts?.filter((device) => device.playback && device.playback.state !== "IDLE").length;
    const chromecastInfo =
        chromecasts && [`${chromecasts.length} found`, casting ? `${casting} casting` : undefined].filter(Boolean).join(" · ");
    // Our own clips show their poster frame from the library; what others cast shows the art the device reports.
    const castArt = [
        ...new Set(
            chromecasts
                ?.filter((device) => device.playback && device.playback.state !== "IDLE")
                .map(({ playback }) => (playback?.clipId ? findVideo(playback.clipId)?.imageUrl : playback?.imageUrl))
                .filter((url): url is string => !!url)
        ),
    ].slice(0, MOSAIC_CLIPS);
    const { state: castState } = useCast();
    // One tile for each Chromecast that plays: what plays, what comes next, and its picture. Our own clips open their player page.
    // The Chromecasts of a group that plays are shown by the tile of the group.
    const runningGroups = (castGroups ?? []).filter((g) => castState?.sessions.some((s) => s.deviceId === g.id));
    const groupMemberIds = new Set(runningGroups.flatMap((g) => g.deviceIds));
    const playingTiles = (chromecasts ?? [])
        .filter((device) => device.playback && device.playback.state !== "IDLE" && !groupMemberIds.has(device.id))
        .map((device) => {
            const { playback } = device;
            const session = castState?.sessions.find((s) => s.deviceId === device.id);
            const titleOf = (id: string | undefined) => findVideo(id)?.name;
            const queue = session?.queue;
            const nextId = queue && (queue.clipIds[queue.index + 1] ?? (queue.repeat ? queue.clipIds[0] : undefined));
            const nextTitle = titleOf(nextId);
            const art = playback?.clipId ? findVideo(playback.clipId)?.imageUrl : playback?.imageUrl;
            return {
                id: device.id,
                title: device.name,
                to: session ? playerPath(device.id) : CHROMECASTS_PATH,
                lines: [`Now: ${playback?.title}`, nextTitle && `Next: ${nextTitle}`],
                picture: art && <Mosaic urls={[art]} />,
            };
        });
    // The player tab of this browser and each group that plays are players like a Chromecast, with a tile of the same kind.
    const ownPlayers = [...runningGroups.map((g) => ({ id: g.id, title: g.name })), { id: PLAYER_TAB_ID, title: "Player tab" }];
    for (const { id, title } of ownPlayers) {
        const session = castState?.sessions.find((s) => s.deviceId === id);
        if (!session) continue;
        const { queue } = session;
        const nextId = queue.clipIds[queue.index + 1] ?? (queue.repeat ? queue.clipIds[0] : undefined);
        const titleOf = (clipId: string | undefined) => findVideo(clipId)?.name;
        const art = findVideo(session.clipId)?.imageUrl;
        playingTiles.push({
            id,
            title,
            to: playerPath(id),
            lines: [`Now: ${titleOf(session.clipId) ?? ""}`, titleOf(nextId) && `Next: ${titleOf(nextId)}`],
            picture: art && <Mosaic urls={[art]} />,
        });
    }
    const playingGroups = castGroups?.filter((g) => castState?.sessions.some((s) => s.deviceId === g.id && s.state !== "ENDED")).length;
    const groupsInfo =
        castGroups &&
        [plural(castGroups.length, "group"), playingGroups ? `${playingGroups} playing` : undefined].filter(Boolean).join(" · ");
    const uploads = useAppSelector(selectUploads);
    const sendingCount = uploads.filter((u) => ["queued", "uploading", "processing"].includes(u.phase)).length;
    const uploadInfo = sendingCount > 0 ? `${sendingCount} in progress` : "Send videos from this device";
    const unlabelled = clips?.filter(isUnlabelled).length;
    const info = clips && [plural(clips.length, "clip"), unlabelled ? `${unlabelled} unlabelled` : undefined].filter(Boolean).join(" · ");

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(auto-fill, minmax(260px, 1fr))" }, gap: 1.5 }}>
                {latest && (
                    <Tile
                        to={latest.path}
                        icon={<PlayArrowIcon />}
                        title="Continue"
                        lines={[latest.video.name]}
                        wrapFirst
                        picture={latest.video.imageUrl && <Mosaic urls={[latest.video.imageUrl]} />}
                    />
                )}
                {continueItems && continueItems.length > 1 && (
                    <Tile
                        to={continueTile.path}
                        icon={continueTile.icon}
                        title={continueTile.label}
                        lines={[`${continueItems.length} started`]}
                        picture={<Mosaic urls={continueItems.flatMap((i) => (i.video.imageUrl ? [i.video.imageUrl] : [])).slice(0, MOSAIC_CLIPS)} />}
                    />
                )}
                {recent && recent.length > 0 && (
                    <Tile
                        to={recentTile.path}
                        icon={recentTile.icon}
                        title={recentTile.label}
                        lines={[`${recent.length} new`]}
                        picture={filmPosters(recent.map((r) => r.item)).length > 0 && <Mosaic urls={filmPosters(recent.map((r) => r.item))} />}
                    />
                )}
                <Tile
                    to={homeVideos.path}
                    icon={homeVideos.icon}
                    title={homeVideos.label}
                    lines={[info]}
                    picture={clips && clips.length > 0 && <Mosaic urls={spreadPosters(clips)} />}
                />
                <Tile
                    to={moviesTile.path}
                    icon={moviesTile.icon}
                    title={moviesTile.label}
                    lines={[movies && plural(movies.length, "film")]}
                    picture={movies && filmPosters(movies).length > 0 && <Mosaic urls={filmPosters(movies)} />}
                />
                <Tile
                    to={tvTile.path}
                    icon={tvTile.icon}
                    title={tvTile.label}
                    lines={[tvSeries && plural(tvSeries.length, "series")]}
                    picture={
                        tvSeries &&
                        filmPosters(tvSeries.map((s) => s.episodes[0])).length > 0 && (
                            <Mosaic urls={filmPosters(tvSeries.map((s) => s.episodes[0]))} />
                        )
                    }
                />
                <Tile
                    to={kidsTile.path}
                    icon={kidsTile.icon}
                    title={kidsTile.label}
                    lines={[kids && plural(kids.length, "film")]}
                    picture={kids && filmPosters(kids).length > 0 && <Mosaic urls={filmPosters(kids)} />}
                />
                <Tile to={UPLOAD_PATH} icon={<UploadIcon />} title="Upload home videos" lines={[uploadInfo]} />
                <Tile to={ripTile.path} icon={ripTile.icon} title={ripTile.label} lines={[ripInfo]} />
                <Tile
                    to={playlistsTile.path}
                    icon={playlistsTile.icon}
                    title={playlistsTile.label}
                    lines={[playlists && plural(playlists.length, "playlist")]}
                    picture={playlistPosters.length > 0 && <Mosaic urls={playlistPosters} />}
                />
                {subtitleDownloads?.enabled && <Tile to={subtitlesTile.path} icon={subtitlesTile.icon} title={subtitlesTile.label} lines={[subtitlesInfo]} />}
                <Tile
                    to={chromecastsTile.path}
                    icon={chromecastsTile.icon}
                    title={chromecastsTile.label}
                    lines={[chromecastInfo]}
                    picture={castArt.length > 0 && <Mosaic urls={castArt} />}
                />
                <Tile to={groupsTile.path} icon={groupsTile.icon} title={groupsTile.label} lines={[groupsInfo]} />
                {playingTiles.map(({ id, title, to, lines, picture }) => (
                    <Tile key={id} to={to} icon={<PlayCircleOutlineIcon />} title={title} lines={lines} picture={picture} />
                ))}
                {activeCopies.length > 0 && (
                    <Tile
                        to={copiesTile.path}
                        icon={copiesTile.icon}
                        title={copiesTile.label}
                        lines={[[copiesMaking ? `${copiesMaking} in progress` : undefined, copiesWaiting ? `${copiesWaiting} waiting` : undefined].filter(Boolean).join(" · ")]}
                    />
                )}
                <Tile
                    to={systemTile.path}
                    icon={systemTile.icon}
                    title={systemTile.label}
                    lines={[
                        systemUnreachable ? "Server does not answer" : mediaDisk && (mediaDisk.available ? `${bytesText(mediaDisk.freeBytes)} free` : "Media disk cannot be read"),
                        systemProblems?.[0] as string | undefined,
                    ]}
                />
            </Box>
            <ScanLibrary />
        </Box>
    );
};
