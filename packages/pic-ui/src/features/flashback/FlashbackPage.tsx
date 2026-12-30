import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import PlaylistRemoveIcon from "@mui/icons-material/PlaylistRemove";
import SortIcon from "@mui/icons-material/Sort";
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Divider, Tab, Tabs, useMediaQuery, useTheme } from "@mui/material";
import { ConfirmDialog, TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { APP_BAR, PageHeader } from "../../common/PageHeader";
import { useHighlightEntry } from "../highlight/useHighlightEntry";
import { useUndo } from "../../common/UndoProvider";
import { PromptDialog } from "../../common/PromptDialog";
import {
    useAddFlashbackPhotosMutation,
    useAddFlashbackSongMutation,
    useClearFlashbackMutation,
    useGetWorkbenchQuery,
    useLazyCheckWorkbenchMusicQuery,
    useRenameFlashbackMutation,
} from "./flashback.api";
import { formatDuration } from "./flashback.util";
import { FlashbackProjectMenu } from "./FlashbackProjectMenu";
import { FlashbackPhotos } from "./FlashbackPhotos";
import { FlashbackRenderPanel } from "./FlashbackRenderPanel";
import { FlashbackSongs } from "./FlashbackSongs";
import { FlashbackBackdropPicker } from "./FlashbackBackdropPicker";
import { FlashbackBorderPicker } from "./FlashbackBorderPicker";
import { FlashbackStylePicker } from "./FlashbackStylePicker";
import { FlashbackTimingPanel } from "./FlashbackTimingPanel";
import { useCastOffset } from "../cast/useCastOffset";
import { useSelection } from "../selection/useSelection";
import { photosInDateOrder, useFlashbackItemActions } from "./useFlashbackItemActions";
import { FLASHBACK_LABEL } from "./useAddToFlashback";
import { useSwitchFlashback } from "./useSwitchFlashback";

/** The selection bar (about 70 px) with its Undo message above it and some air. */
const SELECTION_BAR_SPACE = 150;

/** The sticky page header (one slim row) the edit panel must stay clear of when it sticks. */
const HEADER_PX = 56;
const PANEL_GAP = 12;

const HELP = {
    touch: [
        "Photos and Edit are two tabs: the photos in video order, and the timing, music, preview and render",
        "Tap a photo to open it in the viewer; the cross takes it out",
        "The ⋯ menu: Add chapter cards (a title card for each chapter, from the dates and album names), Remove all cards, Sort by date",
        "The tick button at the top (or the circle on a photo) starts selecting; tap photos to pick them, then use the bar: To start, To end, Take out",
        "Press and hold a photo or a song for a moment, then drag it to a new place (while selecting, dragging a selected photo moves them all)",
        "Seconds per photo empty: the music decides the length",
        "Preview makes a small draft to watch here; Render makes the real video and sends it to Video",
    ],
    desktop: [
        "The Add chapter cards button at the top makes a title card for each chapter (a trip, a month, a year), an opening card and an end card, from the dates and album names. The button next to it takes them out; Undo brings them back",
        "Drag a photo or a card to a new place; the cross takes it out",
        "Click a card to change its text (Enter in the title goes to the next card). Between two photos a + appears: it makes a card right there, with the date or album name as text. Selecting photos that sit together gives Make chapter: a card in front of them (and one after them)",
        "Click a photo: open it in the viewer (zoom, the original)",
        "Click the circle in the corner of a photo (or the tick button at the top) to select; Shift-click picks a range; drag a selected photo to move all selected, or use To start / To end / Take out in the bar; Esc cancels",
        "Drag a song to change the play order",
        "Keys: the arrow keys move between photos (or songs), Enter opens a photo, Space picks one up and the arrow keys move it, Space again drops it, Esc cancels",
        "Keys: Ctrl+D takes the photo or song out, Ctrl+Z undoes the last change, P makes a preview, Shift+R opens Render…",
        "Seconds per photo empty: the music decides the length",
        "Preview makes a small draft to watch here; Render makes the real video and sends it to Video",
        "The arrow next to the name switches to another Flashback",
    ],
};

const stickyTop = () => APP_BAR.sm + HEADER_PX + 8;

/** The workbench: photos in order on the left, music, timing, preview and render on the right. On a narrow screen they are two tabs. */
export const FlashbackPage = () => {
    const navigate = useNavigate();
    const theme = useTheme();
    const wide = useMediaQuery(theme.breakpoints.up("md"));
    const { data, isLoading, isError } = useGetWorkbenchQuery();
    const [checkMusic] = useLazyCheckWorkbenchMusicQuery();
    const [rename] = useRenameFlashbackMutation();
    const [clear] = useClearFlashbackMutation();
    const [addPhotos] = useAddFlashbackPhotosMutation();
    const [addSong] = useAddFlashbackSongMutation();
    const showUndo = useUndo();
    const [tab, setTab] = useState<"photos" | "edit">("photos");
    const [viewing, setViewing] = useState<number | null>(null);
    const castOffset = useCastOffset();
    // The edit panel scrolls inside itself, and is exactly as tall as the room left under its top edge: where it starts (below the title and
    // alerts) or where it sticks. A fixed guess cut its bottom off the screen when the page was too short to scroll it into view.
    const panel = useRef<HTMLDivElement>(null);
    const fitPanel = useCallback(() => {
        const el = panel.current;
        if (!el) return;
        const top = Math.max(el.getBoundingClientRect().top, stickyTop());
        const height = Math.round(Math.max(160, window.innerHeight - top - PANEL_GAP - castOffset));
        // Setting a height moves the layout (a scrollbar comes or goes), which fires the scroll event again: a change of a pixel or two must not
        // start that round again, or the panel flickers between two heights.
        if (Math.abs(height - (parseFloat(el.style.maxHeight) || 0)) <= 2) return;
        el.style.maxHeight = `${height}px`;
    }, [castOffset]);
    useEffect(() => {
        if (!wide) return;
        fitPanel();
        // The panel's own scrolling (reading the Edit panel) does not move it: only the page does.
        const onScroll = (e: Event) => {
            if (e.target !== panel.current) fitPanel();
        };
        window.addEventListener("scroll", onScroll, true); // capture: whatever element the page scrolls in
        window.addEventListener("resize", fitPanel);
        return () => {
            window.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", fitPanel);
        };
    });
    const actions = useFlashbackItemActions(data);
    const itemIds = data?.items.map((i) => i.id) ?? [];
    const selection = useSelection((from, to) => {
        const a = itemIds.indexOf(from);
        const b = itemIds.indexOf(to);
        return itemIds.slice(Math.min(a, b), Math.max(a, b) + 1);
    });
    const portalContainer = usePortalContainerRef();
    const [askSort, setAskSort] = useState(false);
    const [noChapters, setNoChapters] = useState(false);
    const highlightEntry = useHighlightEntry("flashback");
    const { open, duplicate, remove } = useSwitchFlashback();
    const [renaming, setRenaming] = useState(false);
    const [deleting, setDeleting] = useState(false);

    // Once when the page opens: are the songs still in the music library?
    const hasSongs = !!data?.songs.length;
    const [checked, setChecked] = useState(false);
    useEffect(() => {
        if (hasSongs && !checked) {
            setChecked(true);
            void checkMusic();
        }
    }, [hasSongs, checked, checkMusic]);

    if (isLoading) return <CircularProgress sx={{ m: 2 }} />;
    if (isError || !data) return <Alert severity="error">The {FLASHBACK_LABEL} could not be loaded</Alert>;

    /** Clears at once; Undo makes the project active again (if another was picked meanwhile) and puts the photos and songs back in their order. */
    const clearWithUndo = async () => {
        const { id, name, photos, songs } = data;
        const photoIds = photos.map((p) => p.id);
        await clear().unwrap();
        showUndo(`Cleared ${name ?? FLASHBACK_LABEL}`, async () => {
            await open(id).unwrap();
            await addPhotos({ photoIds }).unwrap();
            for (const { source, id: songId, title, artist, durationSec, gainDb } of songs)
                await addSong({ source, id: songId, title, artist, durationSec, gainDb }).unwrap();
        });
    };

    const sorted = photosInDateOrder(data);
    const cardCount = actions.cardCount;
    /** Chapter cards follow the order as it is, so a Flashback that is not by date is asked about first. */
    const chapterCards = async (sortFirst: boolean) => {
        setAskSort(false);
        setNoChapters(false);
        if (sortFirst) await actions.sortByDate();
        const added = await actions.addChapterCards();
        setNoChapters(added === 0);
    };
    const onChapterCards = () => (sorted ? void chapterCards(false) : setAskSort(true));
    /** Icon buttons in the page header, next to the one that starts selecting. */
    const cardButtons = (
        <>
            <TooltipIconButton tooltip="Add chapter cards" tooltipPortal={portalContainer} disabled={data.photos.length < 2} onClick={onChapterCards}>
                <PlaylistAddIcon />
            </TooltipIconButton>
            {cardCount > 0 && (
                <TooltipIconButton tooltip="Remove all cards" tooltipPortal={portalContainer} onClick={() => void actions.removeAllCards()}>
                    <PlaylistRemoveIcon />
                </TooltipIconButton>
            )}
            <TooltipIconButton tooltip="Sort by date" tooltipPortal={portalContainer} disabled={data.photos.length < 2 || sorted} onClick={() => void actions.sortByDate()}>
                <SortIcon />
            </TooltipIconButton>
        </>
    );

    const empty = !data.photos.length && !data.songs.length;
    const photosPanel = <FlashbackPhotos detail={data} actions={actions} viewing={viewing} onView={setViewing} selection={selection} title={data.name ?? FLASHBACK_LABEL} gapAdd={wide} />;
    const editPanels = (
        <>
            <FlashbackSongs songs={data.songs} />
            <Divider />
            {/* Right after the songs: the seconds per photo follow from the music. */}
            <FlashbackTimingPanel detail={data} />
            <Divider />
            {data.photos.length > 0 && (
                <>
                    <FlashbackBorderPicker detail={data} />
                    <Divider />
                    {data.border && (
                        <>
                            <FlashbackBackdropPicker detail={data} />
                            <Divider />
                        </>
                    )}
                </>
            )}
            {/* The style only changes the cards and the text over photos, so it is offered once there are any. */}
            {(cardCount > 0 || data.captions.length > 0) && (
                <>
                    <FlashbackStylePicker detail={data} />
                    <Divider />
                </>
            )}
            <FlashbackRenderPanel detail={data} shortcuts={viewing === null} />
        </>
    );
    return (
        // Room to scroll the last row of photos clear of what floats at the bottom: the cast bar, and while selecting the action bar with its Undo.
        <Box sx={{ pr: wide ? 1 : 0, pb: `${castOffset + (selection.active ? SELECTION_BAR_SPACE : 0)}px` }}>
            <PageHeader
                title={data.name ?? FLASHBACK_LABEL}
                subtitle={`${data.photos.length} photos${cardCount ? ` · ${cardCount} cards` : ""} · ${formatDuration(data.timing.lengthSec)}`}
                backTo="/flashbacks"
                titleExtra={<FlashbackProjectMenu canCreate={!empty || !!data.video || data.trashedCount > 0} />}
                menu={[
                    // On a phone the card actions are in this menu (no room for the buttons); on a computer they are the buttons at the top.
                    ...(wide
                        ? []
                        : [
                              { label: "Add chapter cards", disabled: data.photos.length < 2, onClick: onChapterCards },
                              ...(cardCount > 0 ? [{ label: "Remove all cards", onClick: () => void actions.removeAllCards() }] : []),
                              { label: "Sort by date", disabled: data.photos.length < 2 || sorted, onClick: () => void actions.sortByDate() },
                          ]),
                    highlightEntry(data.id),
                    { label: "Rename…", onClick: () => setRenaming(true) },
                    { label: "Copy as a new Flashback", onClick: () => void duplicate(data.id) },
                    { label: "Clear photos and music", color: "error", disabled: empty, onClick: () => void clearWithUndo() },
                    { label: "Delete this Flashback", color: "error", onClick: () => setDeleting(true) },
                ]}
                extra={wide ? cardButtons : undefined}
                selection={{ active: selection.active, onStart: selection.start }}
                help={{ title: `${FLASHBACK_LABEL} workbench`, sections: HELP }}
            />
            {data.trashedCount > 0 && (
                <Alert severity="info" sx={{ mb: 1 }}>
                    {data.trashedCount} photo(s) of this {FLASHBACK_LABEL} are in the trash and left out.
                </Alert>
            )}
            {empty && (
                <Alert severity="info">
                    Nothing here yet. Use “Add to {FLASHBACK_LABEL}” on photos, albums, days or tags, then come back to set the order and
                    the music.
                </Alert>
            )}
            {noChapters && (
                <Alert severity="info" onClose={() => setNoChapters(false)} sx={{ mb: 1 }}>
                    No chapter cards were needed: the photos are all from one time, or every chapter already has a card.
                </Alert>
            )}
            {wide ? (
                <Box sx={{ display: "flex", gap: 2, alignItems: "flex-start", mt: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>{photosPanel}</Box>
                    <Box
                        ref={panel}
                        sx={{
                            width: 380,
                            flexShrink: 0,
                            position: "sticky",
                            top: stickyTop(),
                            display: "flex",
                            flexDirection: "column",
                            gap: 2,
                            // maxHeight is set by fitPanel; this is the height before it has run.
                            maxHeight: `calc(100vh - ${stickyTop() + PANEL_GAP + castOffset}px)`,
                            overflowY: "auto",
                            // The scrollbar's room is always kept: a bar that comes and goes changes the width, so the text wraps differently and
                            // the height moves across the limit again (it flickered at a browser zoom of 110%, where heights are fractions).
                            scrollbarGutter: "stable",
                            pr: 0.5,
                            // A slim scrollbar, so it does not look like a second page scrollbar next to the real one.
                            scrollbarWidth: "thin",
                            scrollbarColor: `${theme.palette.action.disabled} transparent`,
                            "&::-webkit-scrollbar": { width: 6 },
                            "&::-webkit-scrollbar-thumb": { backgroundColor: theme.palette.action.disabled, borderRadius: 3 },
                            "&::-webkit-scrollbar-track": { background: "transparent" },
                            pb: 3,
                        }}
                    >
                        {editPanels}
                    </Box>
                </Box>
            ) : (
                <>
                    <Tabs
                        value={tab}
                        onChange={(_, v: "photos" | "edit") => setTab(v)}
                        variant="fullWidth"
                        sx={{ borderBottom: 1, borderColor: "divider" }}
                    >
                        <Tab value="photos" label={`Photos (${data.photos.length})`} />
                        <Tab value="edit" label="Edit" />
                    </Tabs>
                    <Box sx={{ mt: 1, px: 1, display: "flex", flexDirection: "column", gap: 2 }}>
                        {tab === "photos" ? photosPanel : editPanels}
                    </Box>
                </>
            )}
            {renaming && (
                <PromptDialog
                    title={`Rename ${FLASHBACK_LABEL}`}
                    label="Name"
                    initial={data.name ?? ""}
                    btnConfirm="Rename"
                    onCancel={() => setRenaming(false)}
                    onSubmit={(name) => {
                        setRenaming(false);
                        void rename({ id: data.id, name });
                    }}
                />
            )}
            <Dialog open={askSort} onClose={() => setAskSort(false)} container={portalContainer.current}>
                <DialogTitle>Sort by date first?</DialogTitle>
                <DialogContent>
                    <DialogContentText>The photos are not in date order. Chapter cards follow the order as it is: sorted, they get one chapter per time.</DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setAskSort(false)}>Cancel</Button>
                    <Button onClick={() => void chapterCards(false)}>Keep the order</Button>
                    <Button variant="contained" onClick={() => void chapterCards(true)}>Sort by date</Button>
                </DialogActions>
            </Dialog>
            <ConfirmDialog
                open={deleting}
                title="Delete"
                confirmText={`Delete “${data.name ?? FLASHBACK_LABEL}” with its photo list, music and preview? The video in Video stays.`}
                btnConfirm="Delete"
                onCancel={() => setDeleting(false)}
                onConfirm={() => {
                    setDeleting(false);
                    navigate("/flashbacks");
                    void remove(data.id);
                }}
            />
        </Box>
    );
};
