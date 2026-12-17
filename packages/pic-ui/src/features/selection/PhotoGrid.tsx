import { Box, Button } from "@mui/material";
import { TimelinePhoto } from "@pic/common";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import { ListPhotoViewer } from "../viewer/PhotoViewer";
import { PhotoTile } from "./PhotoTile";
import { BarExtras, SelectionActionBar } from "./SelectionActionBar";
import { useSelection } from "./useSelection";

const GAP = 2;
const MIN_TILE = 120;

/**
 * A flat grid of photos (search, favorites, tags, album): same tiles, selection, floating action bar and viewer as the timeline.
 * `extraActions` adds buttons to the action bar (e.g. "Remove from album"); `markedId` outlines one photo (the album cover).
 */
export const PhotoGrid = ({
    photos,
    markedId,
    extraActions,
}: {
    photos: TimelinePhoto[];
    markedId?: number | null;
    extraActions?: (ids: number[], done: () => void) => BarExtras;
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    const [viewing, setViewing] = useState<number | null>(null);
    const selection = useSelection();

    useEffect(() => {
        if (!selection.active) return;
        const onKey = (e: KeyboardEvent) => e.key === "Escape" && selection.clear();
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [selection]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const observer = new ResizeObserver(() => setWidth(el.clientWidth));
        observer.observe(el);
        setWidth(el.clientWidth);
        return () => observer.disconnect();
    }, []);

    const columns = Math.max(3, Math.floor((width + GAP) / (MIN_TILE + GAP)));
    const tile = width > 0 ? Math.floor((width - GAP * (columns - 1)) / columns) : MIN_TILE;
    const rows = useMemo(() => {
        const list: number[] = []; // index of the first photo of each row
        for (let i = 0; i < photos.length; i += columns) list.push(i);
        return list;
    }, [photos.length, columns]);

    // A photo that leaves the list (removed from the album) must not stay selected.
    const ids = Array.from(selection.ids).filter((id) => photos.some((p) => p.id === id));
    const done = selection.clear;

    return (
        <Box ref={containerRef}>
            {photos.length > 0 && (
                <Box sx={{ display: "flex", justifyContent: "flex-end", py: 0.5 }}>
                    {!selection.active && (
                        <Button onClick={selection.start}>Select</Button>
                    )}
                </Box>
            )}
            {width > 0 && (
                <Virtuoso
                    useWindowScroll
                    data={rows}
                    overscan={600}
                    itemContent={(_, from) => (
                        <Box sx={{ display: "flex", gap: `${GAP}px`, height: tile, mb: `${GAP}px` }}>
                            {photos.slice(from, from + columns).map((p, i) => (
                                <Box
                                    key={p.id}
                                    sx={{ outline: markedId === p.id ? "3px solid" : "none", outlineColor: "primary.main", outlineOffset: -3 }}
                                >
                                    <PhotoTile photo={p} size={tile} selection={selection} onOpen={() => setViewing(from + i)} />
                                </Box>
                            ))}
                        </Box>
                    )}
                />
            )}
            {selection.active && (
                <SelectionActionBar photoIds={ids} onDone={done} extras={extraActions?.(ids, done)} />
            )}
            {viewing !== null && photos[viewing] && (
                <ListPhotoViewer photos={photos} index={viewing} onChange={setViewing} onClose={() => setViewing(null)} />
            )}
        </Box>
    );
};
