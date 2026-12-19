import { useMemo } from "react";
import { useAppSelector } from "../../hooks";
import { selectHighlightItems, selectHighlightSources } from "./highlightSelectors";

/** Photo id -> the colors of the highlighted tags and albums it is in (in the order of the items). Photos in none are missing. */
export const useHighlightLookup = (): ReadonlyMap<number, string[]> => {
    const items = useAppSelector(selectHighlightItems);
    const sources = useAppSelector(selectHighlightSources);
    return useMemo(() => {
        const lookup = new Map<number, string[]>();
        items.forEach((item, index) => {
            sources[index]?.forEach((photo) => {
                const colors = lookup.get(photo.id);
                if (colors) colors.push(item.color);
                else lookup.set(photo.id, [item.color]);
            });
        });
        return lookup;
    }, [items, sources]);
};
