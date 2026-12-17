import { Alert, Box, Button, CircularProgress, Dialog } from "@mui/material";
import { TimelinePhoto } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import {
    useDeleteAlbumMutation,
    useGetAlbumQuery,
    useRemoveAlbumPhotoMutation,
    useRenameAlbumMutation,
    useSetAlbumCoverMutation,
} from "../timeline/timeline.api";

const TILE = 140;

/** The photos of one album. A tile opens a larger view with buttons to make it the cover or take it out of the album. */
export const AlbumPage = () => {
    const id = Number(useParams().id);
    const navigate = useNavigate();
    const { data, isLoading, isError } = useGetAlbumQuery(id);
    const [renameAlbum] = useRenameAlbumMutation();
    const [deleteAlbum] = useDeleteAlbumMutation();
    const [removePhoto] = useRemoveAlbumPhotoMutation();
    const [setCover] = useSetAlbumCoverMutation();
    const [enlarged, setEnlarged] = useState<TimelinePhoto | null>(null);
    const portalContainer = usePortalContainerRef();

    const rename = () => {
        const name = window.prompt("New name of the album", data?.album.name)?.trim();
        if (name && name !== data?.album.name) void renameAlbum({ id, name });
    };
    const remove = async () => {
        if (!window.confirm(`Delete the album "${data?.album.name}"? The photos stay in the library.`)) return;
        await deleteAlbum(id).unwrap();
        navigate("/albums");
    };

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Button component={Link} to="/albums">
                All albums
            </Button>
            {data && <b>{data.album.name}</b>}
            {data && <Button onClick={rename}>Rename</Button>}
            {data && (
                <Button color="error" onClick={() => void remove()}>
                    Delete
                </Button>
            )}
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The album does not exist any more, or could not be loaded</Alert>}
            {data && !data.photos.length && (
                <Alert severity="info">The album is empty. Add photos with the album button when you view a photo.</Alert>
            )}
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: "2px" }}>
                {data?.photos.map((p) => (
                    <img
                        key={p.id}
                        src={apiUrl(`photos/${p.id}/image/thumb?v=${p.sha256}`)}
                        alt=""
                        loading="lazy"
                        onClick={() => setEnlarged(p)}
                        style={{
                            width: TILE,
                            height: TILE,
                            objectFit: "cover",
                            cursor: "pointer",
                            outline: data.album.coverPhotoId === p.id ? "3px solid #1976d2" : undefined,
                            outlineOffset: -3,
                        }}
                    />
                ))}
            </Box>
            <Dialog
                open={!!enlarged}
                onClose={() => setEnlarged(null)}
                maxWidth={false}
                PaperProps={{ sx: { bgcolor: "black", m: 1 } }}
                container={portalContainer.current}
            >
                {enlarged && (
                    <>
                        <Box sx={{ display: "flex", justifyContent: "center", gap: 1, p: 1 }}>
                            <Button
                                variant="contained"
                                onClick={() => {
                                    void setCover({ id, photoId: enlarged.id });
                                    setEnlarged(null);
                                }}
                            >
                                Use as cover
                            </Button>
                            <Button
                                variant="outlined"
                                color="error"
                                onClick={() => {
                                    void removePhoto({ id, photoId: enlarged.id });
                                    setEnlarged(null);
                                }}
                            >
                                Remove from album
                            </Button>
                        </Box>
                        <img
                            src={apiUrl(`photos/${enlarged.id}/image/preview?v=${enlarged.sha256}`)}
                            alt=""
                            onClick={() => setEnlarged(null)}
                            style={{ width: "96vw", height: "84vh", objectFit: "contain", display: "block", cursor: "pointer" }}
                        />
                    </>
                )}
            </Dialog>
        </Box>
    );
};
