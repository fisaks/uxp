import { Alert, Box, Button, CircularProgress, Divider, useMediaQuery, useTheme } from "@mui/material";
import { ConfirmDialog } from "@uxp/ui-lib";
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { APP_BAR, PageHeader } from "../../common/PageHeader";
import { useHighlightEntry } from "../highlight/useHighlightEntry";
import { useUndo } from "../../common/UndoProvider";
import { PromptDialog } from "../../common/PromptDialog";
import {
    useAddFlashbackPhotosMutation,
    useAddFlashbackSongMutation,
    useClearFlashbackMutation,
    useDeleteFlashbackMutation,
    useDuplicateFlashbackMutation,
    useGetWorkbenchQuery,
    useLazyCheckWorkbenchMusicQuery,
    useOrderFlashbackPhotosMutation,
    useOpenFlashbackMutation,
    useRenameFlashbackMutation,
} from "./flashback.api";
import { formatDuration } from "./flashback.util";
import { FlashbackProjectMenu } from "./FlashbackProjectMenu";
import { FlashbackPhotos } from "./FlashbackPhotos";
import { FlashbackRenderPanel } from "./FlashbackRenderPanel";
import { FlashbackSongs } from "./FlashbackSongs";
import { FlashbackTimingPanel } from "./FlashbackTimingPanel";
import { FLASHBACK_LABEL } from "./useAddToFlashback";

const HELP = {
    touch: ["The workbench is made for a computer. Photos can be added from the phone; they wait here."],
    desktop: [
        "Drag a photo to a new place; the cross takes it out",
        "Click a photo: open it in the viewer (zoom, the original)",
        "Drag a song to change the play order",
        "Keys: the arrow keys move between photos (or songs), Enter opens a photo, Space picks one up and the arrow keys move it, Space again drops it, Esc cancels",
        "Keys: Ctrl+D takes the photo or song out, Ctrl+Z undoes the last change, P makes a preview, Shift+R opens Render…",
        "Seconds per photo empty: the music decides the length",
        "Preview makes a small draft to watch here; Render makes the real video and sends it to Video",
        "The arrow next to the name switches to another Flashback",
    ],
};

/** The workbench: photos in order on the left, music, timing, preview and render on the right. Made for a computer. */
export const FlashbackPage = () => {
    const navigate = useNavigate();
    const theme = useTheme();
    const desktop = useMediaQuery(theme.breakpoints.up("md"));
    const { data, isLoading, isError } = useGetWorkbenchQuery();
    const [checkMusic] = useLazyCheckWorkbenchMusicQuery();
    const [rename] = useRenameFlashbackMutation();
    const [clear] = useClearFlashbackMutation();
    const [open] = useOpenFlashbackMutation();
    const [duplicate] = useDuplicateFlashbackMutation();
    const [orderPhotos] = useOrderFlashbackPhotosMutation();
    const [addPhotos] = useAddFlashbackPhotosMutation();
    const [addSong] = useAddFlashbackSongMutation();
    const showUndo = useUndo();
    const [viewing, setViewing] = useState<number | null>(null);
    const highlightEntry = useHighlightEntry("flashback");
    const [remove] = useDeleteFlashbackMutation();
    const [renaming, setRenaming] = useState(false);
    const [deleting, setDeleting] = useState(false);

    // Once when the page opens: are the songs still in the music library?
    const hasSongs = !!data?.songs.length;
    const [checked, setChecked] = useState(false);
    useEffect(() => {
        if (desktop && hasSongs && !checked) {
            setChecked(true);
            void checkMusic();
        }
    }, [desktop, hasSongs, checked, checkMusic]);

    if (!desktop) {
        return (
            <Box sx={{ p: 1 }}>
                <Alert
                    severity="info"
                    action={
                        <Button component={Link} to="/flashbacks" size="small">
                            My {FLASHBACK_LABEL}s
                        </Button>
                    }
                >
                    The {FLASHBACK_LABEL} workbench is made for a computer. Open it there. Photos can be added from here.
                </Alert>
            </Box>
        );
    }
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

    /** Oldest photo first, whatever order they were added in, so the video follows the time. Undo puts the old order back. */
    const sortByDate = async () => {
        const before = data.photos.map((p) => p.id);
        const sorted = [...data.photos].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt) || a.id - b.id).map((p) => p.id);
        await orderPhotos(sorted).unwrap();
        showUndo("Sorted by date taken", async () => void (await orderPhotos(before).unwrap()));
    };
    const sorted = data.photos.every((p, i) => i === 0 || Date.parse(data.photos[i - 1].takenAt) <= Date.parse(p.takenAt));

    const empty = !data.photos.length && !data.songs.length;
    return (
        <Box sx={{ pr: 1 }}>
            <PageHeader
                title={data.name ?? FLASHBACK_LABEL}
                subtitle={`${data.photos.length} photos · ${formatDuration(data.timing.lengthSec)}`}
                backTo="/flashbacks"
                titleExtra={<FlashbackProjectMenu canCreate={!empty || !!data.video || data.trashedCount > 0} />}
                menu={[
                    highlightEntry(data.id),
                    { label: "Rename…", onClick: () => setRenaming(true) },
                    { label: "Copy as a new Flashback", onClick: () => void duplicate(data.id) },
                    { label: "Sort photos by date taken", disabled: data.photos.length < 2 || sorted, onClick: () => void sortByDate() },
                    { label: "Clear photos and music", color: "error", disabled: empty, onClick: () => void clearWithUndo() },
                    { label: "Delete this Flashback", color: "error", onClick: () => setDeleting(true) },
                ]}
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
            <Box sx={{ display: "flex", gap: 2, alignItems: "flex-start", mt: 1 }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                    <FlashbackPhotos photos={data.photos} viewing={viewing} onView={setViewing} />
                </Box>
                <Box
                    sx={{
                        width: 380,
                        flexShrink: 0,
                        position: "sticky",
                        top: APP_BAR.sm + 8,
                        display: "flex",
                        flexDirection: "column",
                        gap: 2,
                        maxHeight: `calc(100vh - ${APP_BAR.sm + 16}px)`,
                        overflowY: "auto",
                        pr: 0.5,
                    }}
                >
                    <FlashbackTimingPanel detail={data} />
                    <Divider />
                    <FlashbackSongs songs={data.songs} />
                    <Divider />
                    <FlashbackRenderPanel detail={data} shortcuts={viewing === null} />
                </Box>
            </Box>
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
            <ConfirmDialog
                open={deleting}
                title="Delete"
                confirmText={`Delete “${data.name}” with its photo list, music and preview? The video in Video stays.`}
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
