import { closestCenter, DndContext, DragEndEvent, KeyboardCode, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import {
    arrayMove,
    rectSortingStrategy,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Box } from "@mui/material";
import React, { useEffect, useRef, useState } from "react";

// A drag starts after a short move, so a click (open the photo, the cross) still works.
const DRAG_STARTS_AFTER_PX = 4;

const SortableItem = ({ id, index, children }: { id: string; index: number; children: React.ReactNode }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
    return (
        <Box
            ref={setNodeRef}
            {...attributes}
            {...listeners}
            data-sort-index={index}
            style={{ transform: CSS.Transform.toString(transform), transition }}
            sx={{
                position: "relative",
                zIndex: isDragging ? 1 : "auto",
                opacity: isDragging ? 0.7 : 1,
                cursor: "grab",
                touchAction: "none",
                "&:focus-visible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: 1 },
            }}
        >
            {children}
        </Box>
    );
};

type SortableItemsProps<T> = {
    items: T[];
    getKey: (item: T) => string;
    /** The new order, once an item is dropped. */
    onChange: (next: T[]) => void;
    /** "grid" for a wrapping grid of tiles, "list" for rows. */
    layout: "grid" | "list";
    /** The container of the items (the grid), around them. */
    sx?: React.ComponentProps<typeof Box>["sx"];
    renderItem: (item: T, index: number) => React.ReactNode;
    /** A key pressed while an item has the focus (not while one is being moved); call `preventDefault` to say it is used. The arrow keys then move the focus. */
    onItemKey?: (e: React.KeyboardEvent<HTMLElement>, item: T, index: number) => void;
};

/**
 * Items moved by dragging them (@dnd-kit, as in the other apps; the mouse or the keyboard, the others slide aside). The order is shown at once
 * and the change is then sent on, so nothing jumps back while the answer is on its way.
 */
export const SortableItems = <T,>({ items, getKey, onChange, layout, sx, renderItem, onItemKey }: SortableItemsProps<T>) => {
    const [shown, setShown] = useState(items);
    useEffect(() => setShown(items), [items]);
    const keys = shown.map(getKey);
    const container = useRef<HTMLDivElement>(null);
    const moving = useRef(false);
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: DRAG_STARTS_AFTER_PX } }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
            // Space picks an item up and drops it; Enter is left to the page (it opens the photo).
            keyboardCodes: { start: [KeyboardCode.Space], cancel: [KeyboardCode.Esc], end: [KeyboardCode.Space, KeyboardCode.Enter] },
        })
    );

    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        moving.current = false;
        const from = keys.indexOf(String(active.id));
        const to = over ? keys.indexOf(String(over.id)) : -1;
        if (from === -1 || to === -1 || from === to) return;
        const next = arrayMove(shown, from, to);
        setShown(next);
        onChange(next);
    };

    /** Keys on an item (not on a button inside it): the page's keys first, then the arrows move the focus to the neighbour. */
    const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
        const raw = (e.target as HTMLElement).dataset.sortIndex;
        if (moving.current || raw === undefined) return;
        const index = Number(raw);
        onItemKey?.(e, shown[index], index);
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
        const nodes = Array.from(container.current?.querySelectorAll<HTMLElement>(":scope > [data-sort-index]") ?? []);
        // The items in the first row tell how many fit in a row of the grid.
        const perRow = layout === "grid" ? nodes.filter((n) => n.offsetTop === nodes[0].offsetTop).length : 1;
        const step: Record<string, number> =
            layout === "grid" ? { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -perRow, ArrowDown: perRow } : { ArrowUp: -1, ArrowDown: 1 };
        if (!(e.key in step)) return;
        e.preventDefault();
        nodes[index + step[e.key]]?.focus();
    };

    return (
        <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragStart={() => (moving.current = true)}
            onDragCancel={() => (moving.current = false)}
            onDragEnd={handleDragEnd}
        >
            <SortableContext items={keys} strategy={layout === "grid" ? rectSortingStrategy : verticalListSortingStrategy}>
                <Box ref={container} sx={sx} onKeyDown={handleKeyDown}>
                    {shown.map((item, index) => (
                        <SortableItem key={keys[index]} id={keys[index]} index={index}>
                            {renderItem(item, index)}
                        </SortableItem>
                    ))}
                </Box>
            </SortableContext>
        </DndContext>
    );
};
