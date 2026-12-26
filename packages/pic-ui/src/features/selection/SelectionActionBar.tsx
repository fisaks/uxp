import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import DeselectIcon from "@mui/icons-material/Deselect";
import SelectAllIcon from "@mui/icons-material/SelectAll";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import HeartBrokenIcon from "@mui/icons-material/HeartBroken";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import PhotoAlbumOutlinedIcon from "@mui/icons-material/PhotoAlbumOutlined";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import { Box, Button, Chip, Menu, MenuItem, Paper } from "@mui/material";
import { TooltipIconButton, usePortalContainerRef } from "@uxp/ui-lib";
import React, { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
    useAddAlbumPhotosMutation,
    useCreateAlbumMutation,
    useGetAlbumNamesQuery,
    useGetFavoritesQuery,
    useSetFavoritesMutation,
} from "../timeline/timeline.api";
import { AlbumPickerMenu } from "../../common/AlbumPickerMenu";
import { PromptDialog } from "../../common/PromptDialog";
import { useDismissUndo, useLiftUndo, useUndo } from "../../common/UndoProvider";
import { useMoveToTrash } from "./useMoveToTrash";
import { useRotate } from "./useRotate";
import { SelectionHint } from "./SelectionHint";
import { TagPicker } from "./TagPicker";
import { useCastOffset } from "../cast/useCastOffset";
import { FLASHBACK_LABEL, useAddToFlashback } from "../flashback/useAddToFlashback";

/** One action of the bar: icon with a tiny caption on a phone (to fit), text only from `md` up. */
export const BarAction = ({
    label,
    icon,
    color,
    disabled,
    onClick,
}: {
    label: string;
    icon: ReactNode;
    color?: "inherit" | "error";
    disabled?: boolean;
    onClick: (e: React.MouseEvent<HTMLElement>) => void;
}) => (
    <>
        <Button
            aria-label={label}
            color={color}
            disabled={disabled}
            onClick={onClick}
            sx={{
                display: { xs: "flex", md: "none" },
                flexDirection: "column",
                minWidth: { xs: 48, sm: 72 },
                px: 0.5,
                py: 0.25,
                lineHeight: 1.1,
                textTransform: "none",
                color: color === "error" ? "error.main" : undefined,
                bgcolor: "transparent",
                boxShadow: "none",
                "&:hover": { bgcolor: "action.hover" },
                "& .MuiSvgIcon-root": { fontSize: { xs: 24, sm: 32 } },
            }}
        >
            {icon}
            <Box component="span" sx={{ fontSize: { xs: 10, sm: 13 } }}>
                {label}
            </Box>
        </Button>
        <Button
            color={color}
            disabled={disabled}
            onClick={onClick}
            sx={{
                display: { xs: "none", md: "inline-flex" },
                color: color === "error" ? "error.main" : undefined,
                bgcolor: "transparent",
                boxShadow: "none",
                whiteSpace: "nowrap",
            }}
        >
            {label}
        </Button>
    </>
);

export type BarMoreItem = { label: string; onClick: () => void; disabled?: boolean };

/** What a page adds to the bar: extra visible buttons, rare actions (under "More" on a phone, inline from `md` up), and default buttons it does not want. */
export type BarExtras = { visible?: ReactNode; more?: BarMoreItem[]; hide?: ("tag" | "album" | "favorite" | "delete" | "rotate" | "flashback")[];
    /** Puts Trash under More instead of in the bar (pages that already have a "remove from here" action, so the two are not mixed up). */
    trashInMore?: boolean;
};

/** Floats at the bottom of the screen while selecting, so the actions are in reach wherever you have scrolled to. */
export const SelectionActionBar = ({
    photoIds,
    onDone,
    extras,
    allSelected,
    onToggleAll,
}: {
    photoIds: number[];
    onDone: () => void;
    extras?: BarExtras;
    /** With `onToggleAll`: shows a select-all / deselect-all button next to the count. */
    allSelected?: boolean;
    onToggleAll?: () => void;
}) => {
    const { data: albums } = useGetAlbumNamesQuery();
    const castOffset = useCastOffset();
    const { data: favorites } = useGetFavoritesQuery();
    const showUndo = useUndo();
    const dismissUndo = useDismissUndo();
    useEffect(dismissUndo, [dismissUndo]); // the bar takes the place of the Undo that was showing when it opened
    // Actions that keep the selection open show their Undo above the bar.
    const [barHeight, setBarHeight] = useState(0);
    useLiftUndo(barHeight ? barHeight + 8 : 0);
    const observer = useRef<ResizeObserver | null>(null);
    const barRef = useCallback((node: HTMLDivElement | null) => {
        observer.current?.disconnect();
        if (!node) return;
        observer.current = new ResizeObserver(() => setBarHeight(node.offsetHeight));
        observer.current.observe(node);
        setBarHeight(node.offsetHeight);
    }, []);
    const [setFavorites] = useSetFavoritesMutation();
    const [addPhotos] = useAddAlbumPhotosMutation();
    const [createAlbum] = useCreateAlbumMutation();
    const { moveToTrash: askTrash, dialog: trashDialog } = useMoveToTrash();
    const rotate = useRotate();
    const addToFlashback = useAddToFlashback();
    const portalContainer = usePortalContainerRef();
    const [tagging, setTagging] = useState(false);
    const [namingAlbum, setNamingAlbum] = useState(false);
    const [albumAnchor, setAlbumAnchor] = useState<HTMLElement | null>(null);
    const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
    const none = photoIds.length === 0;
    // Everything selected is already a favorite: the button takes them out again, otherwise it adds them all.
    const favoriteIds = new Set(favorites?.map((p) => p.id));
    const allFavorite = !none && photoIds.every((id) => favoriteIds.has(id));
    const toggleFavorite = async () => {
        const ids = photoIds;
        await setFavorites({ photoIds: ids, favorite: !allFavorite }).unwrap();
        onDone();
        if (allFavorite) showUndo(`Removed ${ids.length} from favorites`, () => setFavorites({ photoIds: ids, favorite: true }).unwrap());
    };

    // Photos in an album, with a tag or somebody's favorite are confirmed first; Undo (or the Trash page) brings them back.
    const moveToTrash = () => askTrash(photoIds, onDone);

    const rotateItems: BarMoreItem[] = extras?.hide?.includes("rotate")
        ? []
        : [
              { label: "Rotate left", disabled: none, onClick: () => void rotate(photoIds, -90).then(onDone) },
              { label: "Rotate right", disabled: none, onClick: () => void rotate(photoIds, 90).then(onDone) },
          ];
    const flashbackItems: BarMoreItem[] = extras?.hide?.includes("flashback")
        ? []
        : [{ label: `Add to ${FLASHBACK_LABEL}`, disabled: none, onClick: () => void addToFlashback(photoIds).then((n) => n && onDone()) }];
    const moreItems: BarMoreItem[] = [...(extras?.more ?? []), ...flashbackItems, ...rotateItems, ...(extras?.trashInMore ? [{ label: "Move to Trash", disabled: none, onClick: () => void moveToTrash() }] : [])];

    const addToAlbum = async (albumId: number) => {
        setAlbumAnchor(null);
        await addPhotos({ id: albumId, photoIds }).unwrap();
        onDone();
    };
    const addToNewAlbum = async (name: string) => {
        setNamingAlbum(false);
        const album = await createAlbum({ name }).unwrap();
        await addToAlbum(album.id);
    };

    return (
        <>
            <SelectionHint count={photoIds.length} />
            <Paper
                ref={barRef}
                elevation={8}
                sx={{
                    bgcolor: "background.paper",
                    backgroundImage: "none",
                    border: 1,
                    borderColor: "divider",
                    position: "fixed",
                    zIndex: 1200,
                    display: "flex",
                    alignItems: "center",
                    // Floating pill, centred; on a phone it sits above the tab bar.
                    left: "50%",
                    transform: "translateX(-50%)",
                    bottom: { xs: `calc(72px + ${castOffset}px + env(safe-area-inset-bottom))`, md: `calc(16px + ${castOffset}px + env(safe-area-inset-bottom))` },
                    gap: { xs: 0, md: 1 },
                    px: { xs: 1.5, md: 2 },
                    py: { xs: 0.5, sm: 1 },
                    borderRadius: 8,
                    maxWidth: "calc(100vw - 16px)",
                }}
            >
                <Chip
                    icon={<CloseIcon />}
                    label={
                        <>
                            {photoIds.length}
                            <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>
                                {" selected"}
                            </Box>
                        </>
                    }
                    aria-label="Cancel selection"
                    onClick={onDone}
                    sx={{ mr: 0.5, fontWeight: "bold", height: { xs: 32, sm: 40 }, fontSize: { sm: 16 }, borderRadius: 20 }}
                />
                {onToggleAll && (
                    <TooltipIconButton
                        tooltip={allSelected ? "Deselect all" : "Select all"}
                        tooltipPortal={portalContainer}
                        onClick={onToggleAll}
                        sx={{ mr: 0.5 }}
                    >
                        {allSelected ? <DeselectIcon /> : <SelectAllIcon />}
                    </TooltipIconButton>
                )}
                <Box sx={{ display: "flex", justifyContent: "flex-start", gap: { md: 1 }, overflowX: "auto" }}>
                    {!extras?.hide?.includes("tag") && (
                        <BarAction label="Tag" icon={<LocalOfferOutlinedIcon />} disabled={none} onClick={() => setTagging(true)} />
                    )}
                    {!extras?.hide?.includes("album") && (
                        <BarAction
                            label="Album"
                            icon={<PhotoAlbumOutlinedIcon />}
                            disabled={none}
                            onClick={(e) => setAlbumAnchor(e.currentTarget)}
                        />
                    )}
                    {!extras?.hide?.includes("favorite") && (
                        <BarAction
                            label={allFavorite ? "Unfavorite" : "Favorite"}
                            icon={allFavorite ? <HeartBrokenIcon /> : <FavoriteBorderIcon />}
                            disabled={none}
                            onClick={() => void toggleFavorite()}
                        />
                    )}
                    {extras?.visible}
                    {!extras?.hide?.includes("delete") && !extras?.trashInMore && (
                        <BarAction label="Trash" icon={<DeleteOutlineIcon />} color="error" disabled={none} onClick={() => void moveToTrash()} />
                    )}
                    {moreItems.map((m) => (
                        <Button
                            key={m.label}
                            disabled={m.disabled}
                            onClick={m.onClick}
                            sx={{
                                display: { xs: "none", md: "inline-flex" },
                                bgcolor: "transparent",
                                boxShadow: "none",
                                whiteSpace: "nowrap",
                            }}
                        >
                            {m.label}
                        </Button>
                    ))}
                    {!!moreItems.length && (
                        <Box sx={{ display: { xs: "flex", md: "none" } }}>
                            <BarAction
                                label="More"
                                icon={<MoreHorizIcon />}
                                color="inherit"
                                onClick={(e) => setMoreAnchor(e.currentTarget)}
                            />
                        </Box>
                    )}
                </Box>
                {trashDialog}
                <Menu anchorEl={moreAnchor} open={!!moreAnchor} onClose={() => setMoreAnchor(null)} container={portalContainer.current}>
                    {moreItems.map((m) => (
                        <MenuItem
                            key={m.label}
                            disabled={m.disabled}
                            onClick={() => {
                                setMoreAnchor(null);
                                m.onClick();
                            }}
                        >
                            {m.label}
                        </MenuItem>
                    ))}
                </Menu>
                {tagging && (
                    <TagPicker
                        photoIds={photoIds}
                        onClose={() => setTagging(false)}
                        onDone={() => {
                            setTagging(false);
                            onDone();
                        }}
                    />
                )}
                <AlbumPickerMenu
                    anchor={albumAnchor}
                    albums={albums}
                    onPick={(a) => void addToAlbum(a.id)}
                    onNew={() => {
                        setAlbumAnchor(null);
                        setNamingAlbum(true);
                    }}
                    onClose={() => setAlbumAnchor(null)}
                />
                {namingAlbum && <PromptDialog title="New album" label="Name of the album" btnConfirm="Create" onSubmit={(name) => void addToNewAlbum(name)} onCancel={() => setNamingAlbum(false)} />}
            </Paper>
        </>
    );
};
