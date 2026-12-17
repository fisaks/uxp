import ZoomInIcon from "@mui/icons-material/ZoomIn";
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, IconButton, TextField, Typography } from "@mui/material";
import { GuessedPhoto } from "@pic/common";
import { usePortalContainerRef } from "@uxp/ui-lib";
import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiUrl } from "../../api/pic-urls";
import { useGetGuessedPhotosQuery, useSetPhotoDateMutation } from "../timeline/timeline.api";

const TILE = 110;

/** The photos whose date is a guess (file time). Pick some, give them a day; the date is kept in the database, the files are not touched. */
export const GuessedDates = () => {
    const { data, isLoading, isError } = useGetGuessedPhotosQuery();
    const [setPhotoDate, { isLoading: saving, isError: saveFailed }] = useSetPhotoDateMutation();
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [date, setDate] = useState("");
    const [enlarged, setEnlarged] = useState<GuessedPhoto | null>(null);
    const portalContainer = usePortalContainerRef();

    const folders = useMemo(() => {
        const map = new Map<string, GuessedPhoto[]>();
        for (const photo of data ?? []) map.set(photo.folder, [...(map.get(photo.folder) ?? []), photo]);
        return Array.from(map.entries());
    }, [data]);

    const toggle = (ids: number[], on: boolean) =>
        setSelected((old) => {
            const next = new Set(old);
            ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
            return next;
        });

    const apply = async () => {
        await setPhotoDate({ ids: Array.from(selected), date }).unwrap();
        setSelected(new Set());
    };

    return (
        <Box sx={{ p: { xs: 1, sm: 0 } }}>
            <Button component={Link} to="/library">
                Back to the library
            </Button>
            {isLoading && <CircularProgress sx={{ m: 2 }} />}
            {isError && <Alert severity="error">The photos could not be loaded</Alert>}
            {saveFailed && <Alert severity="error">The date could not be saved</Alert>}
            {data && !data.length && <Alert severity="success">No photo has a guessed date.</Alert>}
            {!!data?.length && (
                <>
                    <Box
                        sx={{
                            position: "sticky",
                            top: 0,
                            zIndex: 2,
                            bgcolor: "background.paper",
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 1,
                            alignItems: "center",
                            py: 1,
                        }}
                    >
                        <TextField type="date" size="small" value={date} onChange={(e) => setDate(e.target.value)} />
                        <Button variant="contained" disabled={!selected.size || !date || saving} onClick={() => void apply()}>
                            Set date on {selected.size} selected
                        </Button>
                    </Box>
                    {folders.map(([folder, photos]) => {
                        const ids = photos.map((p) => p.id);
                        const all = ids.every((id) => selected.has(id));
                        return (
                            <Box key={folder} sx={{ mb: 2 }}>
                                <Box sx={{ display: "flex", alignItems: "center" }}>
                                    <Checkbox
                                        checked={all}
                                        indeterminate={!all && ids.some((id) => selected.has(id))}
                                        onChange={(e) => toggle(ids, e.target.checked)}
                                    />
                                    <Typography variant="subtitle2" sx={{ wordBreak: "break-all" }}>
                                        {folder} · {photos.length}
                                    </Typography>
                                </Box>
                                <Box sx={{ display: "flex", flexWrap: "wrap", gap: "2px" }}>
                                    {photos.map((p) => (
                                        <Box
                                            key={p.id}
                                            sx={{
                                                position: "relative",
                                                width: TILE,
                                                height: TILE,
                                                cursor: "pointer",
                                                outline: selected.has(p.id) ? "3px solid" : "none",
                                                outlineColor: "primary.main",
                                                outlineOffset: -3,
                                            }}
                                            onClick={() => toggle([p.id], !selected.has(p.id))}
                                        >
                                            <img
                                                src={apiUrl(`photos/${p.id}/image/thumb?v=${p.sha256}`)}
                                                alt=""
                                                loading="lazy"
                                                style={{ width: TILE, height: TILE, objectFit: "cover", display: "block" }}
                                            />
                                            <IconButton
                                                size="small"
                                                aria-label="Enlarge"
                                                sx={{
                                                    position: "absolute",
                                                    right: 2,
                                                    bottom: 2,
                                                    bgcolor: "rgba(0,0,0,0.5)",
                                                    color: "common.white",
                                                    "&:hover": { bgcolor: "rgba(0,0,0,0.7)" },
                                                }}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setEnlarged(p);
                                                }}
                                            >
                                                <ZoomInIcon fontSize="small" />
                                            </IconButton>
                                        </Box>
                                    ))}
                                </Box>
                            </Box>
                        );
                    })}
                </>
            )}
            <Dialog
                open={!!enlarged}
                onClose={() => setEnlarged(null)}
                maxWidth={false}
                PaperProps={{ sx: { bgcolor: "black", m: 1 } }}
                container={portalContainer.current}
            >
                {enlarged && (
                    <img
                        src={apiUrl(`photos/${enlarged.id}/image/preview?v=${enlarged.sha256}`)}
                        alt=""
                        onClick={() => setEnlarged(null)}
                        style={{ width: "96vw", height: "94vh", objectFit: "contain", display: "block", cursor: "pointer" }}
                    />
                )}
            </Dialog>
        </Box>
    );
};
