import RemoveCircleOutlineIcon from "@mui/icons-material/RemoveCircleOutline";
import { Alert, Box, CircularProgress } from "@mui/material";
import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useUndo } from "../../common/UndoProvider";
import { useAlbumActions } from "./useAlbumActions";
import { PhotoGrid } from "../selection/PhotoGrid";
import { BarAction } from "../selection/SelectionActionBar";
import {
    useGetAlbumQuery,
    useAddAlbumPhotosMutation,
    useRemoveAlbumPhotoMutation,
    useSetAlbumCoverMutation,
} from "../timeline/timeline.api";

/** The photos of one album. Select photos to take them out of the album; select one to make it the cover. */
export const AlbumPage = () => {
    const id = Number(useParams().id);
    const navigate = useNavigate();
    const { data, isLoading, isError } = useGetAlbumQuery(id);
    const showUndo = useUndo();
    const [addPhotos] = useAddAlbumPhotosMutation();
    const [removePhoto] = useRemoveAlbumPhotoMutation();
    const [setCover] = useSetAlbumCoverMutation();

    const { entries, dialogs } = useAlbumActions(() => navigate("/albums"));

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The album does not exist any more, or could not be loaded</Alert>}
            {data && !data.photos.length && (
                <Alert severity="info">The album is empty. Add photos with the album button when you view a photo.</Alert>
            )}
            {data && (
                <PhotoGrid
                    photos={data.photos}
                    header={{
                        title: data.album.name,
                        subtitle: `${data.photos.length} photos`,
                        backTo: "/albums",
                        menu: entries(data.album),
                    }}
                    markedId={data.album.coverPhotoId}
                    takeOut={{
                        label: "Remove from this album",
                        run: (photoId) =>
                            void removePhoto({ id, photoId })
                                .unwrap()
                                .then(() => showUndo("Removed from the album", () => addPhotos({ id, photoIds: [photoId] }).unwrap())),
                    }}
                    extraActions={(ids, done) => ({
                        hide: ["album"], // already in an album
                        trashInMore: true,
                        visible: (
                            <BarAction
                                label="Remove"
                                icon={<RemoveCircleOutlineIcon />}
                                disabled={!ids.length}
                                onClick={() => {
                                    void Promise.all(ids.map((photoId) => removePhoto({ id, photoId }).unwrap())).then(() => {
                                        done();
                                        showUndo(`Removed ${ids.length} from the album`, () => addPhotos({ id, photoIds: ids }).unwrap());
                                    });
                                }}
                            />
                        ),
                        more: [
                            {
                                label: "Make cover",
                                disabled: ids.length !== 1,
                                onClick: () => {
                                    void setCover({ id, photoId: ids[0] });
                                    done();
                                },
                            },
                        ],
                    })}
                />
            )}
            {dialogs}
        </Box>
    );
};
