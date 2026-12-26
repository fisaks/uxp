import {
    closestCenter,
    DndContext,
    DragEndEvent,
    DragMoveEvent,
    DragOverlay,
    DragStartEvent,
    KeyboardCode,
    KeyboardSensor,
    MouseSensor,
    TouchSensor,
    useSensor,
    useSensors,
} from "@dnd-kit/core";
import {
    arrayMove,
    rectSortingStrategy,
    SortableContext,
    sortableKeyboardCoordinates,
    useSortable,
    verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS, getEventCoordinates } from "@dnd-kit/utilities";
import { Box } from "@mui/material";
import { DragAutoScroll } from "./DragAutoScroll";
import React, { useEffect, useRef, useState } from "react";

// A drag starts after a short move, so a click (open the photo, the cross) still works.
const DRAG_STARTS_AFTER_PX = 4;
const TOUCH_HOLD_MS = 250;
const TOUCH_MOVE_PX = 8;

const SortableItem = ({ id, index, hidden, children }: { id: string; index: number; hidden: boolean; children: React.ReactNode }) => {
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
                opacity: isDragging ? 0.35 : 1,
                cursor: "grab",
                visibility: hidden ? "hidden" : "visible",
                touchAction: "manipulation",
                // A long press must not select text or open the browser's image menu.
                userSelect: "none",
                WebkitTouchCallout: "none",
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
    /** The new order, once an item is dropped, and the key of the item that was carried. */
    onChange: (next: T[], movedKey: string) => void;
    /** "grid" for a wrapping grid of tiles, "list" for rows. */
    layout: "grid" | "list";
    /** The container of the items (the grid), around them. */
    sx?: React.ComponentProps<typeof Box>["sx"];
    renderItem: (item: T, index: number) => React.ReactNode;
    /** A key pressed while an item has the focus (not while one is being moved); call `preventDefault` to say it is used. The arrow keys then move the focus. */
    onItemKey?: (e: React.KeyboardEvent<HTMLElement>, item: T, index: number) => void;
    /** The keys of the other items that go with the one picked up (a selection): they are hidden in their cells while it is carried and ride along in a pile under the pointer. */
    carryAlong?: (carriedKey: string) => string[];
};

/** How many of the carried-along items show behind the carried one. */
const PILE_VISIBLE = 2;

/**
 * Items moved by dragging them (@dnd-kit, as in the other apps; the mouse or the keyboard, the others slide aside). The order is shown at once
 * and the change is then sent on, so nothing jumps back while the answer is on its way.
 */
export const SortableItems = <T,>({ items, getKey, onChange, layout, sx, renderItem, onItemKey, carryAlong }: SortableItemsProps<T>) => {
    const [shown, setShown] = useState(items);
    useEffect(() => setShown(items), [items]);
    // The items carried along stay in their cells, invisible, while the drag lasts: the layout must not change under the finger (the page would
    // get shorter, the browser can resize and dnd-kit cancels a drag on a resize).
    const [along, setAlong] = useState<string[]>([]);
    const shownAll = shown;
    const visible = shownAll;
    const keys = visible.map(getKey);
    const container = useRef<HTMLDivElement>(null);
    const moving = useRef(false);
    // The item being carried (drawn in the overlay under the pointer) and where the pointer is, for the scrolling.
    const [carried, setCarried] = useState<string | null>(null);
    const startY = useRef<number | null>(null);
    const pointerY = useRef<number | null>(null);
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: DRAG_STARTS_AFTER_PX } }),
        // A finger has to rest on the item for a moment, so a swipe still scrolls the page.
        useSensor(TouchSensor, { activationConstraint: { delay: TOUCH_HOLD_MS, tolerance: TOUCH_MOVE_PX } }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
            // Space picks an item up and drops it; Enter is left to the page (it opens the photo).
            keyboardCodes: { start: [KeyboardCode.Space], cancel: [KeyboardCode.Esc], end: [KeyboardCode.Space, KeyboardCode.Enter] },
        })
    );

    const handleDragStart = ({ active, activatorEvent }: DragStartEvent) => {
        moving.current = true;
        setCarried(String(active.id));
        const all = new Set(shownAll.map(getKey));
        setAlong((carryAlong?.(String(active.id)) ?? []).filter((k) => k !== String(active.id) && all.has(k)));
        startY.current = getEventCoordinates(activatorEvent)?.y ?? null;
        pointerY.current = startY.current;
    };
    const handleDragMove = ({ delta }: DragMoveEvent) => {
        pointerY.current = startY.current === null ? null : startY.current + delta.y;
    };
    const stopMoving = () => {
        moving.current = false;
        setCarried(null);
        setAlong([]);
        pointerY.current = null;
    };
    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        stopMoving();
        const from = keys.indexOf(String(active.id));
        const to = over ? keys.indexOf(String(over.id)) : -1;
        if (from === -1 || to === -1 || from === to) return;
        // With items carried along, the parent puts them in at the dropped one.
        const next = arrayMove(visible, from, to);
        if (!along.length) setShown(next);
        onChange(next, String(active.id));
    };

    /** Keys on an item (not on a button inside it): the page's keys first, then the arrows move the focus to the neighbour. */
    const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
        const raw = (e.target as HTMLElement).dataset.sortIndex;
        if (moving.current || raw === undefined) return;
        const index = Number(raw);
        onItemKey?.(e, visible[index], index);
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
            autoScroll={false}
            onDragStart={handleDragStart}
            onDragMove={handleDragMove}
            onDragCancel={stopMoving}
            onDragEnd={handleDragEnd}
        >
            <DragAutoScroll pointerY={pointerY} container={container} keys={keys} />
            <SortableContext items={keys} strategy={layout === "grid" ? rectSortingStrategy : verticalListSortingStrategy}>
                <Box ref={container} sx={sx} onKeyDown={handleKeyDown}>
                    {visible.map((item, index) => (
                        <SortableItem key={keys[index]} id={keys[index]} index={index} hidden={along.includes(keys[index])}>
                            {renderItem(item, index)}
                        </SortableItem>
                    ))}
                </Box>
            </SortableContext>
            <DragOverlay>
                {carried !== null && keys.indexOf(carried) !== -1 && (
                    <Box sx={{ position: "relative", cursor: "grabbing" }}>
                        {/* The ones carried along, a little behind and to the side, as a pile. */}
                        {along
                            .slice(0, PILE_VISIBLE)
                            .map((k, n) => ({ k, n, at: shownAll.findIndex((i) => getKey(i) === k) }))
                            .filter(({ at }) => at !== -1)
                            .reverse()
                            .map(({ k, n, at }) => (
                                <Box
                                    key={k}
                                    sx={{
                                        position: "absolute",
                                        inset: 0,
                                        pointerEvents: "none",
                                        boxShadow: 3,
                                        transform: `translate(${(n + 1) * 7}px, ${(n + 1) * 7}px) rotate(${(n + 1) * 3}deg)`,
                                    }}
                                >
                                    {renderItem(shownAll[at], at)}
                                </Box>
                            ))}
                        <Box sx={{ position: "relative", boxShadow: 6, opacity: 0.95 }}>
                            {renderItem(shownAll[shownAll.findIndex((i) => getKey(i) === carried)], shownAll.findIndex((i) => getKey(i) === carried))}
                        </Box>
                        {along.length > 0 && (
                            <Box
                                sx={{
                                    position: "absolute",
                                    top: -8,
                                    right: -8,
                                    minWidth: 24,
                                    height: 24,
                                    px: 0.75,
                                    borderRadius: 12,
                                    bgcolor: "primary.main",
                                    color: "primary.contrastText",
                                    fontSize: 13,
                                    fontWeight: "bold",
                                    lineHeight: "24px",
                                    textAlign: "center",
                                    boxShadow: 3,
                                }}
                            >
                                {along.length + 1}
                            </Box>
                        )}
                    </Box>
                )}
            </DragOverlay>
        </DndContext>
    );
};
