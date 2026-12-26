import { Box } from "@mui/material";
import { TimelinePhoto } from "@pic/common";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Virtuoso } from "react-virtuoso";
import { PageHeader, PageHeaderProps } from "../../common/PageHeader";
import { Slideshow } from "../slideshow/Slideshow";
import { ListPhotoViewer } from "../viewer/PhotoViewer";
import { TakeOut, useTakeOutTool } from "../viewer/useTakeOutTool";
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
    header,
    inTrash,
    takeOut,
}: {
    photos: TimelinePhoto[];
    markedId?: number | null;
    extraActions?: (ids: number[], done: () => void) => BarExtras;
    header?: PageHeaderProps;
    /** The photos are in the Trash: the viewer offers no favorite, album, delete, caption or tags. */
    inTrash?: boolean;
    /** The viewer gets a button and the X key that take the open photo out of the list the page shows (an album, a tag). */
    takeOut?: TakeOut;
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    const [viewing, setViewing] = useState<number | null>(null);
    const [slideshow, setSlideshow] = useState<TimelinePhoto[] | null>(null);
    const closeSlideshow = useCallback(() => setSlideshow(null), []);
    const closeViewer = useCallback(() => setViewing(null), []);
    const tools = useTakeOutTool(takeOut, viewing === null ? undefined : photos[viewing]?.id);
    // The URL names the open photo (`?photo=`): coming back to this page (Back, reload, a link) opens it again.
    const [params] = useSearchParams();
    const photoParam = params.get("photo");
    useEffect(() => {
        if (viewing !== null || !photoParam) return;
        const index = photos.findIndex((p) => p.id === Number(photoParam));
        if (index >= 0) setViewing(index);
    }, [viewing, photoParam, photos]);
    const selection = useSelection((from, to) => {
        const a = photos.findIndex((p) => p.id === from);
        const b = photos.findIndex((p) => p.id === to);
        if (a < 0 || b < 0) return [to];
        return photos.slice(Math.min(a, b), Math.max(a, b) + 1).map((p) => p.id);
    });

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
    const allSelected = photos.length > 0 && ids.length === photos.length;

    const barExtras = (): BarExtras => {
        const extras = extraActions?.(ids, done);
        const play = { label: "Slideshow", disabled: !ids.length, onClick: () => setSlideshow(photos.filter((p) => selection.ids.has(p.id))) };
        return { ...extras, more: [...(extras?.more ?? []), ...(inTrash ? [] : [play])] };
    };
    const menu = photos.length && !inTrash ? [{ label: "Slideshow", onClick: () => setSlideshow(photos) }, ...(header?.menu ?? [])] : header?.menu;

    return (
        <Box ref={containerRef}>
            <PageHeader {...header} menu={menu} selection={photos.length ? { active: selection.active, onStart: selection.start } : undefined} />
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
                                    sx={{
                                        outline: markedId === p.id ? "3px solid" : "none",
                                        outlineColor: "primary.main",
                                        outlineOffset: -3,
                                    }}
                                >
                                    <PhotoTile photo={p} size={tile} selection={selection} onOpen={() => setViewing(from + i)} />
                                </Box>
                            ))}
                        </Box>
                    )}
                />
            )}
            {selection.active && (
                <SelectionActionBar
                    photoIds={ids}
                    onDone={done}
                    extras={barExtras()}
                    allSelected={allSelected}
                    onToggleAll={() =>
                        selection.setMany(
                            photos.map((p) => p.id),
                            !allSelected
                        )
                    }
                />
            )}
            {slideshow && <Slideshow photos={slideshow} startIndex={0} onClose={closeSlideshow} />}
            {viewing !== null && (
                <ListPhotoViewer photos={photos} index={viewing} onChange={setViewing} onClose={closeViewer} inTrash={inTrash} tools={tools} title={header?.title} />
            )}
        </Box>
    );
};
