import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EventIcon from "@mui/icons-material/Event";
import { Box, ButtonBase, Paper, Typography } from "@mui/material";
import React, { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useGetStatusQuery } from "../status/status.api";
import { PrefetchLibrary } from "./PrefetchLibrary";
import { ScanLibrary } from "./ScanLibrary";

type TileProps = {
    to: string;
    icon: React.ReactElement;
    title: string;
    /** Lines of live information, the first one the most important. */
    lines: (string | undefined)[];
};

// The same tile as the home pages of the video and audio apps.
const Tile: React.FC<TileProps> = ({ to, icon, title, lines }) => (
    <Paper
        variant="outlined"
        sx={{
            overflow: "hidden",
            borderRadius: { xs: 2, sm: 3 },
            transition: "box-shadow 0.2s, border-color 0.2s",
            "@media (hover: hover)": { "&:hover": { boxShadow: 4, borderColor: "primary.main" } },
        }}
    >
        <ButtonBase
            component={Link}
            to={to}
            sx={{
                display: "flex",
                alignItems: "stretch",
                width: "100%",
                height: "100%",
                minHeight: 112,
                p: 1.5,
                gap: 0.5,
                textAlign: "left",
            }}
        >
            <Box sx={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 0.5 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, color: "primary.main" }}>
                    {icon}
                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                        {title}
                    </Typography>
                </Box>
                <Box>
                    {lines.filter(Boolean).map((line, index) => (
                        <Typography key={index} variant="body2" color={index === 0 ? "text.primary" : "text.secondary"} noWrap>
                            {line}
                        </Typography>
                    ))}
                </Box>
            </Box>
        </ButtonBase>
    </Paper>
);

const count = (n: number) => `${n} ${n === 1 ? "photo" : "photos"}`;

/** The upkeep of the library as tiles (guessed dates, the Trash), and the scan under them. */
export const LibraryPage = () => {
    // The counts change on the other pages: fetch them again each time this page opens.
    const { data } = useGetStatusQuery(undefined, { refetchOnMountOrArgChange: true });
    return (
        <Box sx={{ p: { xs: 0, sm: 2 } }}>
            <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", sm: "repeat(auto-fill, minmax(260px, 1fr))" }, gap: 1.5 }}>
                <Tile
                    to="/guessed"
                    icon={<EventIcon />}
                    title="Guessed dates"
                    lines={[data && (data.guessedCount ? `${count(data.guessedCount)} need a date` : "Every photo has a date")]}
                />
                <Tile
                    to="/trash"
                    icon={<DeleteOutlineIcon />}
                    title="Trash"
                    lines={[data && (data.trash.count ? count(data.trash.count) : "Empty")]}
                />
            </Box>
            <Box sx={{ mt: 2, px: { xs: 1, sm: 0 } }}>
                <ScanLibrary />
            </Box>
            <Box sx={{ mt: 1, px: { xs: 1, sm: 0 } }}>
                <PrefetchLibrary />
            </Box>
        </Box>
    );
};
