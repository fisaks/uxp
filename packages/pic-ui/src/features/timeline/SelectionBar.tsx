import { Box, Button, Menu, MenuItem } from "@mui/material";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { useAddAlbumPhotosMutation, useAddTagToPhotosMutation, useCreateAlbumMutation, useGetAlbumsQuery, useGetTagsQuery } from "./timeline.api";

/** Shown while selecting photos: how many, and buttons to tag them or put them in an album. */
export const SelectionBar = ({ photoIds, onDone }: { photoIds: number[]; onDone: () => void }) => {
    const { data: tags } = useGetTagsQuery();
    const { data: albums } = useGetAlbumsQuery();
    const [addTag] = useAddTagToPhotosMutation();
    const [addPhotos] = useAddAlbumPhotosMutation();
    const [createAlbum] = useCreateAlbumMutation();
    const portalContainer = usePortalContainerRef();
    const [tagAnchor, setTagAnchor] = useState<HTMLElement | null>(null);
    const [albumAnchor, setAlbumAnchor] = useState<HTMLElement | null>(null);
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
        <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
            <b>{photoIds.length} selected</b>
            <Button disabled={none} onClick={(e) => setTagAnchor(e.currentTarget)}>
                Tag
            </Button>
            <Button disabled={none} onClick={(e) => setAlbumAnchor(e.currentTarget)}>
                Album
            </Button>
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
        </Box>
    );
};
