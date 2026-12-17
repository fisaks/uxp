import CloseIcon from "@mui/icons-material/Close";
import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import PhotoAlbumOutlinedIcon from "@mui/icons-material/PhotoAlbumOutlined";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import { Box, Button, Chip, Menu, MenuItem, Paper } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { ReactNode, useState } from "react";
import {
    useAddAlbumPhotosMutation,
    useAddTagToPhotosMutation,
    useCreateAlbumMutation,
    useGetAlbumsQuery,
    useGetTagsQuery,
} from "../timeline/timeline.api";

/** One action of the bar: icon with a tiny caption on a phone (to fit), text only from `sm` up. */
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
                display: { xs: "flex", sm: "none" },
                flexDirection: "column",
                minWidth: 48,
                px: 0.5,
                py: 0.25,
                lineHeight: 1.1,
                textTransform: "none",
                bgcolor: "transparent",
                boxShadow: "none",
                "&:hover": { bgcolor: "action.hover" },
            }}
        >
            {icon}
            <span style={{ fontSize: 10 }}>{label}</span>
        </Button>
        <Button
            color={color}
            disabled={disabled}
            onClick={onClick}
            sx={{ display: { xs: "none", sm: "inline-flex" }, bgcolor: "transparent", boxShadow: "none" }}
        >
            {label}
        </Button>
    </>
);

export type BarMoreItem = { label: string; onClick: () => void; disabled?: boolean };

/** What a page adds to the bar: extra visible buttons, rare actions (under "More" on a phone, inline from `sm` up), and default buttons it does not want. */
export type BarExtras = { visible?: ReactNode; more?: BarMoreItem[]; hide?: ("tag" | "album")[] };

/** Floats at the bottom of the screen while selecting, so the actions are in reach wherever you have scrolled to. */
export const SelectionActionBar = ({ photoIds, onDone, extras }: { photoIds: number[]; onDone: () => void; extras?: BarExtras }) => {
    const { data: tags } = useGetTagsQuery();
    const { data: albums } = useGetAlbumsQuery();
    const [addTag] = useAddTagToPhotosMutation();
    const [addPhotos] = useAddAlbumPhotosMutation();
    const [createAlbum] = useCreateAlbumMutation();
    const portalContainer = usePortalContainerRef();
    const [tagAnchor, setTagAnchor] = useState<HTMLElement | null>(null);
    const [albumAnchor, setAlbumAnchor] = useState<HTMLElement | null>(null);
    const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
    const none = photoIds.length === 0;

    const tagWith = async (name: string | undefined) => {
        setTagAnchor(null);
        const text = name?.trim();
        if (!text) return;
        await addTag({ photoIds, name: text }).unwrap();
        onDone();
    };
    const addToAlbum = async (albumId: number) => {
        setAlbumAnchor(null);
        await addPhotos({ id: albumId, photoIds }).unwrap();
        onDone();
    };
    const addToNewAlbum = async () => {
        setAlbumAnchor(null);
        const name = window.prompt("Name of the new album")?.trim();
        if (!name) return;
        const album = await createAlbum({ name }).unwrap();
        await addToAlbum(album.id);
    };

    return (
        <Paper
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
                bottom: { xs: "calc(72px + env(safe-area-inset-bottom))", md: "calc(16px + env(safe-area-inset-bottom))" },
                gap: { xs: 0, sm: 1 },
                px: { xs: 1.5, sm: 2 },
                py: 0.5,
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
                sx={{ mr: 0.5, fontWeight: "bold" }}
            />
            <Box sx={{ display: "flex", justifyContent: "flex-start", gap: { sm: 1 }, overflowX: "auto" }}>
                {!extras?.hide?.includes("tag") && (
                    <BarAction label="Tag" icon={<LocalOfferOutlinedIcon />} disabled={none} onClick={(e) => setTagAnchor(e.currentTarget)} />
                )}
                {!extras?.hide?.includes("album") && (
                    <BarAction label="Album" icon={<PhotoAlbumOutlinedIcon />} disabled={none} onClick={(e) => setAlbumAnchor(e.currentTarget)} />
                )}
                {extras?.visible}
                {extras?.more?.map((m) => (
                    <Button
                        key={m.label}
                        disabled={m.disabled}
                        onClick={m.onClick}
                        sx={{ display: { xs: "none", sm: "inline-flex" }, bgcolor: "transparent", boxShadow: "none" }}
                    >
                        {m.label}
                    </Button>
                ))}
                {!!extras?.more?.length && (
                    <Box sx={{ display: { xs: "flex", sm: "none" } }}>
                        <BarAction label="More" icon={<MoreHorizIcon />} color="inherit" onClick={(e) => setMoreAnchor(e.currentTarget)} />
                    </Box>
                )}
            </Box>
            <Menu anchorEl={moreAnchor} open={!!moreAnchor} onClose={() => setMoreAnchor(null)} container={portalContainer.current}>
                {extras?.more?.map((m) => (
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
            <Menu anchorEl={tagAnchor} open={!!tagAnchor} onClose={() => setTagAnchor(null)} container={portalContainer.current}>
                {tags?.map((t) => (
                    <MenuItem key={t.id} onClick={() => void tagWith(t.name)}>
                        {t.name}
                    </MenuItem>
                ))}
                <MenuItem onClick={() => void tagWith(window.prompt("Name of the tag") ?? undefined)}>New tag…</MenuItem>
            </Menu>
            <Menu anchorEl={albumAnchor} open={!!albumAnchor} onClose={() => setAlbumAnchor(null)} container={portalContainer.current}>
                {albums?.map((a) => (
                    <MenuItem key={a.id} onClick={() => void addToAlbum(a.id)}>
                        {a.name}
                    </MenuItem>
                ))}
                <MenuItem onClick={() => void addToNewAlbum()}>New album…</MenuItem>
            </Menu>
        </Paper>
    );
};
