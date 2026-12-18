import FavoriteIcon from "@mui/icons-material/FavoriteBorder";
import LibraryIcon from "@mui/icons-material/PhotoLibrary";
import PhotosIcon from "@mui/icons-material/Photo";
import AlbumsIcon from "@mui/icons-material/PhotoAlbum";
import SearchIcon from "@mui/icons-material/Search";
import TagIcon from "@mui/icons-material/LocalOfferOutlined";
import {
    BottomNavigation,
    BottomNavigationAction,
    Box,
    List,
    ListItemButton,
    ListItemIcon,
    ListItemText,
    Paper,
    useMediaQuery,
    useTheme,
} from "@mui/material";
import React from "react";
import { APP_BAR } from "../../common/PageHeader";
import { matchPath, useLocation, useNavigate } from "react-router-dom";

const TABS = [
    { path: "/", label: "Photos", icon: <PhotosIcon /> },
    { path: "/search", label: "Search", icon: <SearchIcon /> },
    { path: "/albums", label: "Albums", icon: <AlbumsIcon /> },
    { path: "/favorites", label: "Favorites", icon: <FavoriteIcon /> },
    { path: "/tags", label: "Tags", icon: <TagIcon /> },
    { path: "/library", label: "Library", icon: <LibraryIcon /> },
];

/** Which tab is lit: the one whose path the page is under (an album page lights Albums). The guessed-dates and Trash pages live under Library. */
const activePath = (pathname: string) => {
    if (pathname.startsWith("/guessed") || pathname.startsWith("/trash")) return "/library";
    const found = TABS.filter((t) => t.path !== "/").find((t) => matchPath({ path: t.path, end: false }, pathname));
    return found?.path ?? "/";
};

/** Left rail on a desktop, bottom tab bar on a phone. The pages are the children. */
export const PicShell = ({ children }: { children: React.ReactNode }) => {
    const theme = useTheme();
    const desktop = useMediaQuery(theme.breakpoints.up("md"));
    const navigate = useNavigate();
    const active = activePath(useLocation().pathname);

    if (desktop) {
        return (
            <Box sx={{ display: "flex", alignItems: "flex-start" }}>
                <List component="nav" sx={{ width: 180, flexShrink: 0, position: "sticky", top: { xs: APP_BAR.xs + 8, sm: APP_BAR.sm + 8 } }}>
                    {TABS.map((t) => (
                        <ListItemButton key={t.path} selected={t.path === active} onClick={() => navigate(t.path)}>
                            <ListItemIcon sx={{ minWidth: 40, color: "primary.main" }}>{t.icon}</ListItemIcon>
                            <ListItemText primary={t.label} />
                        </ListItemButton>
                    ))}
                </List>
                <Box sx={{ flex: 1, minWidth: 0 }}>{children}</Box>
            </Box>
        );
    }
    return (
        <>
            {/* room so the last row is not hidden behind the bar */}
            <Box sx={{ pb: "calc(64px + env(safe-area-inset-bottom))" }}>{children}</Box>
            <Paper elevation={8} sx={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 1100, pb: "env(safe-area-inset-bottom)" }}>
                <BottomNavigation showLabels value={active} onChange={(_, v: string) => navigate(v)}>
                    {TABS.map((t) => (
                        <BottomNavigationAction key={t.path} value={t.path} label={t.label} icon={t.icon} sx={{ minWidth: 0, px: 0 }} />
                    ))}
                </BottomNavigation>
            </Paper>
        </>
    );
};
