import { MenuEntry } from "../../common/ItemMenu";
import { useAppDispatch, useAppSelector } from "../../hooks";
import { selectHighlightItems } from "./highlightSelectors";
import { highlightAdded, highlightRemoved, HighlightKind } from "./highlightSlice";

/** The menu switch "Highlight in timeline" for one tag or album: on while it is among the timeline's highlights. */
export const useHighlightEntry = (kind: HighlightKind) => {
    const dispatch = useAppDispatch();
    const items = useAppSelector(selectHighlightItems);
    return (id: number): MenuEntry => {
        const on = items.some((i) => i.kind === kind && i.id === id);
        return { label: "Highlight in timeline", checked: on, onClick: () => dispatch(on ? highlightRemoved({ kind, id }) : highlightAdded({ kind, id })) };
    };
};
