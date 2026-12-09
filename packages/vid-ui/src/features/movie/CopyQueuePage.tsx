import { Box, Button, CircularProgress, List, ListItem, ListItemText, Stack, Typography } from "@mui/material";
import { MovieCopyState, MovieItem } from "@vid/common";
import React from "react";
import { Link } from "react-router-dom";
import { useAppSelector } from "../../hooks";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useCancelMovieCopyMutation, useGetMovieItemsQuery } from "./movie.api";
import { movieName } from "./movieFormat";
import { selectActiveMovieCopies } from "./movieCopySelectors";
import { moviePath, seriesPath } from "./movieSections";

const itemPath = (item: MovieItem) => (item.category === "tv" ? seriesPath(item.series ?? "") : moviePath(item.category, item.id));

const statusText = ({ status, percent }: MovieCopyState) =>
    status === "queued" ? "Waiting" : status === "indexing" ? `Finishing${percent === undefined ? "" : ` ${Math.round(percent)} %`}` : percent === undefined ? "Copying" : `${Math.round(percent)} %`;

/** Every copy of a film with another audio track that waits or is made, of all films: what a film being played or cast waits for is marked, and cannot be cancelled. */
export const CopyQueuePage: React.FC = () => {
    const copies = useAppSelector(selectActiveMovieCopies);
    const { data: items } = useGetMovieItemsQuery(undefined);
    const [cancelMovieCopy] = useCancelMovieCopyMutation();

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Typography variant="h5" sx={{ mb: 1 }}>
                Preparing audio
            </Typography>
            {copies.length === 0 && <Typography color="text.secondary">Nothing is being prepared.</Typography>}
            <List disablePadding>
                {copies.map((copy) => {
                    const item = items?.find((i) => i.id === copy.id);
                    const track = item?.audioTracks[copy.audio]?.label ?? `Track ${copy.audio + 1}`;
                    const detail = [track, copy.stereo ? "browser (stereo)" : "TV (surround)", copy.playing ? "playing" : undefined].filter(Boolean).join(" · ");
                    return (
                        <ListItem key={`${copy.id}|${copy.audio}|${copy.stereo}`} divider sx={{ px: { xs: 1, sm: 2 }, gap: 1 }}>
                            <ListItemText
                                primary={item ? movieName(item) : copy.id}
                                secondary={detail}
                                slotProps={{ primary: { component: item ? Link : "span", ...(item && { to: itemPath(item) }), color: "inherit" } }}
                            />
                            <Stack direction="row" alignItems="center" gap={1} flexShrink={0}>
                                {copy.status !== "queued" && <CircularProgress size={18} variant={copy.percent === undefined ? "indeterminate" : "determinate"} value={copy.percent} />}
                                <Typography color="text.secondary" noWrap>
                                    {statusText(copy)}
                                </Typography>
                                {!copy.playing && (
                                    <Button size="small" color="inherit" onClick={() => void cancelMovieCopy({ id: copy.id, audio: copy.audio, stereo: copy.stereo })}>
                                        Cancel
                                    </Button>
                                )}
                            </Stack>
                        </ListItem>
                    );
                })}
            </List>
        </Box>
    );
};
