import FlashbackIcon from "@mui/icons-material/Movie";
import FavoriteIcon from "@mui/icons-material/FavoriteBorder";
import LibraryIcon from "@mui/icons-material/PhotoLibrary";
import PhotosIcon from "@mui/icons-material/Photo";
import AlbumsIcon from "@mui/icons-material/PhotoAlbum";
import MoreIcon from "@mui/icons-material/MoreHoriz";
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
    Menu,
    MenuItem,
    Paper,
    useMediaQuery,
    useTheme,
} from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { FLASHBACK_LABEL } from "../flashback/useAddToFlashback";
import { APP_BAR } from "../../common/PageHeader";
import { matchPath, useLocation, useNavigate } from "react-router-dom";

/** `desktopOnly`: not a tab of the phone bar, which has no room for more; the "More" menu there lists these instead (Library as well, rarely used on a phone). */
const TABS: { path: string; label: string; icon: React.ReactElement; desktopOnly?: boolean }[] = [
    { path: "/", label: "Photos", icon: <PhotosIcon /> },
    { path: "/search", label: "Search", icon: <SearchIcon /> },
    { path: "/albums", label: "Albums", icon: <AlbumsIcon /> },
    { path: "/favorites", label: "Favorites", icon: <FavoriteIcon /> },
    { path: "/tags", label: "Tags", icon: <TagIcon /> },
    { path: "/flashback", label: FLASHBACK_LABEL, icon: <FlashbackIcon />, desktopOnly: true },
    { path: "/library", label: "Library", icon: <LibraryIcon />, desktopOnly: true },
];

const MORE = "more";
/** What the phone's "More" menu opens: the Flashback list (the workbench page itself is desktop only) and the Library. */
const MORE_ITEMS = [
    { path: "/flashbacks", label: FLASHBACK_LABEL, icon: <FlashbackIcon /> },
    { path: "/library", label: "Library", icon: <LibraryIcon /> },
];

/** Which tab is lit: the one whose path the page is under (an album page lights Albums). The guessed-dates and Trash pages live under Library. */
const activePath = (pathname: string) => {
    if (pathname.startsWith("/guessed") || pathname.startsWith("/trash")) return "/library";
    if (pathname.startsWith("/flashback")) return "/flashback";
    const found = TABS.filter((t) => t.path !== "/").find((t) => matchPath({ path: t.path, end: false }, pathname));
    return found?.path ?? "/";
};

/** Left rail on a desktop, bottom tab bar on a phone. The pages are the children. */
export const PicShell = ({ children }: { children: React.ReactNode }) => {
    const theme = useTheme();
    const desktop = useMediaQuery(theme.breakpoints.up("md"));
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const active = activePath(pathname);
    const portalContainer = usePortalContainerRef();
    const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);

    if (desktop) {
        return (
            <Box sx={{ display: "flex", alignItems: "flex-start" }}>
                <List
                    component="nav"
                    sx={{ width: 180, flexShrink: 0, position: "sticky", top: { xs: APP_BAR.xs + 8, sm: APP_BAR.sm + 8 } }}
                >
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
                <BottomNavigation
                    showLabels
                    value={TABS.some((t) => !t.desktopOnly && t.path === active) ? active : MORE}
                    onChange={(e, v: string) => (v === MORE ? setMoreAnchor(e.currentTarget as HTMLElement) : navigate(v))}
                >
                    {TABS.filter((t) => !t.desktopOnly).map((t) => (
                        <BottomNavigationAction key={t.path} value={t.path} label={t.label} icon={t.icon} sx={{ minWidth: 0, px: 0 }} />
                    ))}
                    <BottomNavigationAction value={MORE} label="More" icon={<MoreIcon />} sx={{ minWidth: 0, px: 0 }} />
                </BottomNavigation>
                <Menu
                    anchorEl={moreAnchor}
                    open={!!moreAnchor}
                    onClose={() => setMoreAnchor(null)}
                    container={portalContainer.current}
                    anchorOrigin={{ vertical: "top", horizontal: "right" }}
                    transformOrigin={{ vertical: "bottom", horizontal: "right" }}
                >
                    {MORE_ITEMS.map((m) => (
                        <MenuItem
                            key={m.path}
                            selected={activePath(pathname) === (m.path === "/flashbacks" ? "/flashback" : m.path)}
                            onClick={() => {
                                setMoreAnchor(null);
                                navigate(m.path);
                            }}
                        >
                            <ListItemIcon sx={{ color: "primary.main" }}>{m.icon}</ListItemIcon>
                            {m.label}
                        </MenuItem>
                    ))}
                </Menu>
            </Paper>
        </>
    );
};
