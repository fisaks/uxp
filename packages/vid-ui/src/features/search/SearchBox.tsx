import ClearIcon from "@mui/icons-material/Clear";
import SearchIcon from "@mui/icons-material/Search";
import {
    Box,
    Button,
    ClickAwayListener,
    InputAdornment,
    List,
    ListItemAvatar,
    ListItemButton,
    ListItemText,
    ListSubheader,
    Paper,
    Popper,
    TextField,
    Typography,
} from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { thumbnailUrl } from "../../api/home-video-api";
import { MovieItem } from "@vid/common";
import { HOME_VIDEOS_PATH, SEARCH_PATH } from "../../menu";
import { clipName, formatDate } from "../home-video/clipFormat";
import { clipPath } from "../home-video/ClipTile";
import { useGetClipsQuery } from "../home-video/home-video.api";
import { moviePath, MovieSectionCategory, seriesPath } from "../movie/movieSections";
import { posterUrl } from "../movie/movieUrls";
import { LabelledIconButton } from "../shared/LabelledIconButton";
import { useClipSearch } from "./useClipSearch";
import { useMovieSearch } from "./useMovieSearch";

export const SEARCH_PARAM = "q";

const DROPDOWN_MAX_HEIGHT = "70vh";
const DROPDOWN_HITS = 8;
const POSTER_WIDTH = 64;
const FILM_POSTER_WIDTH = 40;

/** Where a film or a series is: an episode is shown on the page of its series. */
const moviePathOf = (item: MovieItem) =>
    item.series ? seriesPath(item.series) : moviePath(item.category as MovieSectionCategory, item.id);

type SearchBoxProps = {
    /** Puts the cursor in the box when it is shown, for a box that was opened by pressing the search icon. */
    autoFocus?: boolean;
    /** Called when the search is done: the list was opened or a hit was chosen. */
    onDone?: () => void;
};

/**
 * The search box of the app: while typing, a dropdown shows the best few clips and the best few films and series. Enter opens the search page
 * with the words in its address, on the home videos list it filters the list instead, where the clips that match are shown together with the
 * other filters. "Show all results" of the clips opens that list.
 */
export const SearchBox: React.FC<SearchBoxProps> = ({ autoFocus, onDone }) => {
    const { pathname, search } = useLocation();
    const navigate = useNavigate();
    const portalContainer = usePortalContainerRef();
    const { data: clips } = useGetClipsQuery();
    const anchorRef = useRef<HTMLDivElement>(null);
    const bare = pathname.replace(/\/$/, "");
    const onList = bare === HOME_VIDEOS_PATH;
    const onSearchPage = bare === SEARCH_PATH;
    // On the list and on the search page the box starts with the words of the page.
    const [query, setQuery] = useState(() => (onList || onSearchPage ? (new URLSearchParams(search).get(SEARCH_PARAM) ?? "") : ""));
    const [open, setOpen] = useState(false);
    // A word taken away on the search page, as a chip, is taken out of the box too.
    useEffect(() => {
        if (onSearchPage) setQuery(new URLSearchParams(search).get(SEARCH_PARAM) ?? "");
    }, [onSearchPage, search]);
    const trimmed = query.trim();
    const ids = useClipSearch(trimmed);
    const movieHits = useMovieSearch(trimmed) ?? [];
    const hits = useMemo(() => {
        const byId = new Map((clips ?? []).map((clip) => [clip.id, clip]));
        return (ids ?? []).flatMap((id) => byId.get(id) ?? []);
    }, [clips, ids]);

    /** Shows all the clips that match on the list, keeping the other filters of the list. */
    const showAll = (words = trimmed) => {
        const params = new URLSearchParams(onList ? search : "");
        if (words) params.set(SEARCH_PARAM, words);
        else params.delete(SEARCH_PARAM);
        setOpen(false);
        navigate({ pathname: HOME_VIDEOS_PATH, search: params.toString() });
        onDone?.();
    };

    /** Shows the films, the series and the clips that match: on the list the list is filtered, elsewhere the search page is opened. */
    const showResults = (words = trimmed) => {
        if (onList) return showAll(words);
        const params = new URLSearchParams(onSearchPage ? search : "");
        if (words) params.set(SEARCH_PARAM, words);
        else params.delete(SEARCH_PARAM);
        setOpen(false);
        navigate({ pathname: SEARCH_PATH, search: params.toString() });
        onDone?.();
    };

    const clear = () => {
        setQuery("");
        // An emptied box also empties the words of the page.
        if ((onList || onSearchPage) && new URLSearchParams(search).has(SEARCH_PARAM)) showResults("");
    };

    return (
        <ClickAwayListener onClickAway={() => setOpen(false)}>
            <Box ref={anchorRef} sx={{ minWidth: 0 }}>
                <TextField
                    size="small"
                    fullWidth
                    autoFocus={autoFocus}
                    placeholder="Search"
                    value={query}
                    onChange={(e) => {
                        setQuery(e.target.value);
                        // The field can keep focus after the dropdown was closed, so typing has to open it again.
                        setOpen(true);
                    }}
                    onFocus={() => setOpen(true)}
                    onKeyDown={(e) => {
                        if (e.key === "Escape") setOpen(false);
                        if (e.key === "Enter") showResults();
                    }}
                    slotProps={{
                        input: {
                            startAdornment: (
                                <InputAdornment position="start">
                                    <SearchIcon fontSize="small" color="primary" />
                                </InputAdornment>
                            ),
                            endAdornment: query ? (
                                <InputAdornment position="end">
                                    <LabelledIconButton label="Clear the search" onClick={clear}>
                                        <ClearIcon fontSize="small" />
                                    </LabelledIconButton>
                                </InputAdornment>
                            ) : undefined,
                        },
                    }}
                />
                <Popper
                    open={open && trimmed !== "" && ids !== undefined}
                    anchorEl={anchorRef.current}
                    container={portalContainer.current}
                    placement="bottom-start"
                    sx={{ zIndex: (theme) => theme.zIndex.modal, width: anchorRef.current?.clientWidth }}
                >
                    <Paper elevation={8} sx={{ mt: 0.5, maxHeight: DROPDOWN_MAX_HEIGHT, overflowY: "auto", minWidth: 280 }}>
                        {hits.length === 0 && movieHits.length === 0 ? (
                            <Typography color="text.secondary" sx={{ p: 1.5 }}>
                                Nothing found.
                            </Typography>
                        ) : (
                            <List dense disablePadding>
                                {hits.length > 0 && movieHits.length > 0 && <ListSubheader disableSticky>Home videos</ListSubheader>}
                                {hits.slice(0, DROPDOWN_HITS).map((clip) => (
                                    <ListItemButton
                                        key={clip.id}
                                        onClick={() => {
                                            setOpen(false);
                                            navigate(clipPath(clip.id));
                                            onDone?.();
                                        }}
                                    >
                                        <ListItemAvatar sx={{ minWidth: POSTER_WIDTH + 12 }}>
                                            <Box
                                                component="img"
                                                src={thumbnailUrl(clip.id)}
                                                alt=""
                                                sx={{
                                                    display: "block",
                                                    width: POSTER_WIDTH,
                                                    aspectRatio: "16 / 9",
                                                    objectFit: "cover",
                                                    borderRadius: 0.5,
                                                }}
                                            />
                                        </ListItemAvatar>
                                        <ListItemText
                                            primary={clipName(clip)}
                                            secondary={clip.title && clip.date ? formatDate(clip.date) : undefined}
                                            slotProps={{ primary: { noWrap: true } }}
                                        />
                                    </ListItemButton>
                                ))}
                                {hits.length > 0 && (
                                    <Box sx={{ p: 0.5 }}>
                                        <Button size="small" onClick={() => showAll()}>
                                            {hits.length > DROPDOWN_HITS ? `Show all ${hits.length} results` : "Show on the list"}
                                        </Button>
                                    </Box>
                                )}
                                {movieHits.length > 0 && <ListSubheader disableSticky>Films and series</ListSubheader>}
                                {movieHits.slice(0, DROPDOWN_HITS).map((item) => (
                                    <ListItemButton
                                        key={item.id}
                                        onClick={() => {
                                            setOpen(false);
                                            navigate(moviePathOf(item));
                                            onDone?.();
                                        }}
                                    >
                                        <ListItemAvatar sx={{ minWidth: POSTER_WIDTH + 12 }}>
                                            <Box
                                                sx={{
                                                    width: FILM_POSTER_WIDTH,
                                                    aspectRatio: "2 / 3",
                                                    bgcolor: "action.hover",
                                                    borderRadius: 0.5,
                                                    overflow: "hidden",
                                                }}
                                            >
                                                {item.hasPoster && (
                                                    <Box
                                                        component="img"
                                                        src={posterUrl(item.id)}
                                                        alt=""
                                                        sx={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
                                                    />
                                                )}
                                            </Box>
                                        </ListItemAvatar>
                                        <ListItemText
                                            primary={item.series ?? item.title}
                                            secondary={item.series ? "Series" : item.year ? String(item.year) : undefined}
                                            slotProps={{ primary: { noWrap: true } }}
                                        />
                                    </ListItemButton>
                                ))}
                                {movieHits.length > 0 && !onList && (
                                    <Box sx={{ p: 0.5 }}>
                                        <Button size="small" onClick={() => showResults()}>
                                            Show all results
                                        </Button>
                                    </Box>
                                )}
                            </List>
                        )}
                    </Paper>
                </Popper>
            </Box>
        </ClickAwayListener>
    );
};
