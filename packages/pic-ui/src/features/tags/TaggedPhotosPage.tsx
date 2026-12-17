import LocalOfferOutlinedIcon from "@mui/icons-material/LocalOfferOutlined";
import { Alert, Box, CircularProgress } from "@mui/material";
import React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTagActions } from "./useTagActions";
import { PhotoGrid } from "../selection/PhotoGrid";
import { BarAction } from "../selection/SelectionActionBar";
import { useGetTaggedPhotosQuery, useUntagPhotosMutation } from "../timeline/timeline.api";

/** The photos with one tag. */
export const TaggedPhotosPage = () => {
    const id = Number(useParams().id);
    const { data, isLoading, isError } = useGetTaggedPhotosQuery(id);
    const navigate = useNavigate();
    const { entries, dialogs } = useTagActions(() => navigate("/tags"));
    const [untag] = useUntagPhotosMutation();
    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The tag has no photos any more, or could not be loaded</Alert>}
            {data && (
                <PhotoGrid
                    photos={data.photos}
                    header={{ title: data.tag.name, subtitle: `${data.photos.length} photos`, backTo: "/tags", menu: entries(data.tag) }}
                    extraActions={(ids, done) => ({
                        hide: ["tag"], // these photos are already tagged
                        visible: (
                            <BarAction
                                label="Untag"
                                icon={<LocalOfferOutlinedIcon />}
                                disabled={!ids.length}
                                onClick={() => {
                                    void untag({ tagId: id, photoIds: ids }).unwrap().then(done);
                                }}
                            />
                        ),
                    })}
                />
            )}
            {dialogs}
        </Box>
    );
};
