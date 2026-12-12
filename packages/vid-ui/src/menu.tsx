import ChildCareIcon from "@mui/icons-material/ChildCare";
import CastIcon from "@mui/icons-material/Cast";
import MovieIcon from "@mui/icons-material/Movie";
import TvIcon from "@mui/icons-material/Tv";
import SpeakerGroupIcon from "@mui/icons-material/SpeakerGroup";
import AlbumIcon from "@mui/icons-material/Album";
import SubtitlesIcon from "@mui/icons-material/Subtitles";
import PlaylistPlayIcon from "@mui/icons-material/PlaylistPlay";
import AutorenewIcon from "@mui/icons-material/Autorenew";
import FiberNewIcon from "@mui/icons-material/FiberNew";
import HistoryIcon from "@mui/icons-material/History";
import StorageIcon from "@mui/icons-material/Storage";
import VideoLibraryIcon from "@mui/icons-material/VideoLibrary";
import React from "react";

export type MenuItem = { path: string; label: string; icon: React.ReactElement };

/** The places of the app: the tiles of the home page, and what the top bar calls the page you are on. */
export const MENU_ITEMS: MenuItem[] = [
    { path: "/home-videos", label: "Home videos", icon: <VideoLibraryIcon /> },
    { path: "/chromecasts", label: "Chromecasts", icon: <CastIcon /> },
    { path: "/playlists", label: "Playlists", icon: <PlaylistPlayIcon /> },
    { path: "/cast-groups", label: "Cast groups", icon: <SpeakerGroupIcon /> },
    { path: "/movies", label: "Movies", icon: <MovieIcon /> },
    { path: "/kids", label: "Kids", icon: <ChildCareIcon /> },
    { path: "/tv", label: "TV", icon: <TvIcon /> },
    { path: "/rip", label: "Disc ripping", icon: <AlbumIcon /> },
    { path: "/subtitles", label: "Subtitle downloads", icon: <SubtitlesIcon /> },
    { path: "/continue", label: "Continue watching", icon: <HistoryIcon /> },
    { path: "/recent", label: "Recently added", icon: <FiberNewIcon /> },
    { path: "/copies", label: "Preparing audio", icon: <AutorenewIcon /> },
    { path: "/system", label: "System", icon: <StorageIcon /> },
];

export const HOME_PATH = "/";
export const HOME_LABEL = "Video";
export const HOME_VIDEOS_PATH = MENU_ITEMS[0].path;
export const UPLOAD_PATH = `${HOME_VIDEOS_PATH}/upload`;
export const CHROMECASTS_PATH = MENU_ITEMS[1].path;
export const PLAYLISTS_PATH = MENU_ITEMS[2].path;
export const CAST_GROUPS_PATH = MENU_ITEMS[3].path;
export const MOVIES_PATH = MENU_ITEMS[4].path;
export const KIDS_PATH = MENU_ITEMS[5].path;
export const TV_PATH = MENU_ITEMS[6].path;
export const RIP_PATH = MENU_ITEMS[7].path;
export const SUBTITLES_PATH = MENU_ITEMS[8].path;
export const CONTINUE_PATH = MENU_ITEMS[9].path;
export const RECENT_PATH = MENU_ITEMS[10].path;
export const COPIES_PATH = MENU_ITEMS[11].path;
export const SYSTEM_PATH = MENU_ITEMS[12].path;

/** The page of the search results, which is not a place of the menu. */
export const SEARCH_PATH = "/search";

export const PLAYER_PATH = "/player";
export const playerPath = (deviceId: string) => `${PLAYER_PATH}/${encodeURIComponent(deviceId)}`;

/** The page of the player tab, opened in a window of its own without the header and the menus of the app. */
export const PLAYER_WINDOW_PATH = "/player-window";
