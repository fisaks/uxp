import MovieIcon from "@mui/icons-material/Movie";
import { Box, ButtonBase, CircularProgress, LinearProgress, Typography } from "@mui/material";
import React from "react";
import { Link } from "react-router-dom";
import { PAGE_WIDTH } from "../shared/pageWidth";
import { useContinueItems } from "./useContinueItems";

/** The films, episodes and clips the user left in the middle, the latest first, each opening its page where Continue is. */
export const ContinueWatchingPage: React.FC = () => {
    const items = useContinueItems();
    if (!items) return <CircularProgress sx={{ display: "block", mx: "auto", mt: 4 }} />;
    if (items.length === 0) return <Typography sx={{ p: 2 }}>Nothing is started.</Typography>;

    return (
        <Box sx={{ p: { xs: 0, sm: 2 }, maxWidth: PAGE_WIDTH, mx: "auto" }}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(auto-fill, minmax(160px, 1fr))" }, gap: 1.5 }}>
                {items.map(({ entry, video, path }) => (
                    <ButtonBase key={entry.itemId} component={Link} to={path} sx={{ display: "block", textAlign: "left", width: "100%" }}>
                        <Box
                            sx={{
                                aspectRatio: video.portrait ? "2 / 3" : "16 / 9",
                                bgcolor: "action.hover",
                                borderRadius: 1,
                                overflow: "hidden",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            {video.imageUrl ? (
                                <Box
                                    component="img"
                                    src={video.imageUrl}
                                    alt=""
                                    loading="lazy"
                                    sx={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
                                />
                            ) : (
                                <MovieIcon color="disabled" sx={{ fontSize: 48 }} />
                            )}
                        </Box>
                        <LinearProgress variant="determinate" value={(entry.positionSec / entry.durationSec) * 100} sx={{ mt: 0.5 }} />
                        <Typography
                            variant="body2"
                            // Two lines are kept for the name, so the tiles of a row are as high as each other, and a long name has a third.
                            sx={{
                                mt: 0.5,
                                lineHeight: 1.3,
                                minHeight: "2.6em",
                                overflowWrap: "anywhere",
                                display: "-webkit-box",
                                WebkitLineClamp: 3,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                            }}
                        >
                            {video.name}
                        </Typography>
                    </ButtonBase>
                ))}
            </Box>
        </Box>
    );
};
