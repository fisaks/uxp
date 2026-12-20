import { ErrorCodes } from "@uxp/common";
import { useEffect } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { useGetFlashbackQuery } from "../flashback/flashback.api";
import { useGetAlbumQuery, useGetTaggedPhotosQuery } from "../timeline/timeline.api";
import { highlightRemoved, HighlightKind } from "./highlightSlice";
import { selectHighlightItems } from "./highlightSelectors";

/** Keeps one highlighted tag or album loaded (and reloaded when it changes); drops it from the highlights when it no longer exists. */
const Source = ({ kind, id }: { kind: HighlightKind; id: number }) => {
    const dispatch = useAppDispatch();
    const tag = useGetTaggedPhotosQuery(id, { skip: kind !== "tag" });
    const album = useGetAlbumQuery(id, { skip: kind !== "album" });
    const flashback = useGetFlashbackQuery(id, { skip: kind !== "flashback" });
    const error = (kind === "tag" ? tag : kind === "album" ? album : flashback).error;
    const gone = !!error && "error" in error && error.error.code === ErrorCodes.NOT_FOUND;
    useEffect(() => {
        if (gone) dispatch(highlightRemoved({ kind, id }));
    }, [gone, dispatch, kind, id]);
    return null;
};

/** Renders nothing: mounted on the timeline page so the highlighted tags and albums stay cached while it is open. */
export const HighlightSubscriptions = () => {
    const items = useAppSelector(selectHighlightItems);
    return (
        <>
            {items.map((i) => (
                <Source key={`${i.kind}-${i.id}`} kind={i.kind} id={i.id} />
            ))}
        </>
    );
};
