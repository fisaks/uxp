import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import StarBorderIcon from "@mui/icons-material/StarBorder";
import { Alert, Box, Button, CircularProgress } from "@mui/material";
import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { PhotoGrid } from "../selection/PhotoGrid";
import { BarAction } from "../selection/SelectionActionBar";
import {
    useDeleteAlbumMutation,
    useGetAlbumQuery,
    useRemoveAlbumPhotoMutation,
    useRenameAlbumMutation,
    useSetAlbumCoverMutation,
} from "../timeline/timeline.api";

/** The photos of one album. Select photos to take them out of the album; select one to make it the cover. */
export const AlbumPage = () => {
    const id = Number(useParams().id);
    const navigate = useNavigate();
    const { data, isLoading, isError } = useGetAlbumQuery(id);
    const [renameAlbum] = useRenameAlbumMutation();
    const [deleteAlbum] = useDeleteAlbumMutation();
    const [removePhoto] = useRemoveAlbumPhotoMutation();
    const [setCover] = useSetAlbumCoverMutation();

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
            {data && (
                <PhotoGrid
                    photos={data.photos}
                    markedId={data.album.coverPhotoId}
                    extraActions={(ids, done) => (
                        <>
                            {ids.length === 1 && (
                                <BarAction
                                    label="Cover"
                                    icon={<StarBorderIcon />}
                                    onClick={() => {
                                        void setCover({ id, photoId: ids[0] });
                                        done();
                                    }}
                                />
                            )}
                            <BarAction
                                label="Remove"
                                icon={<DeleteOutlineIcon />}
                                color="error"
                                disabled={!ids.length}
                                onClick={() => {
                                    void Promise.all(ids.map((photoId) => removePhoto({ id, photoId }).unwrap())).then(done);
                                }}
                            />
                        </>
                    )}
                />
            )}
        </Box>
    );
};
