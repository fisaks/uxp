import { useDndContext } from "@dnd-kit/core";
import React, { useEffect, useRef } from "react";

// How close to the top or bottom edge of the scrolling area the pointer has to be, and the fastest scroll per frame.
const EDGE_PX = 100;
const MAX_STEP_PX = 20;

/** The element the page scrolls in, found by walking up through shadow roots (dnd-kit's own search stops at the first one); the window if none. */
const scrollParentOf = (start: HTMLElement | null): HTMLElement | Window => {
    let node: Node | null = start;
    while (node) {
        const parent: Node | null = node.parentNode instanceof ShadowRoot ? node.parentNode.host : node.parentNode;
        if (
            parent instanceof HTMLElement &&
            /(auto|scroll)/.test(getComputedStyle(parent).overflowY) &&
            parent.scrollHeight > parent.clientHeight
        ) {
            return parent;
        }
        node = parent;
    }
    return window;
};

/**
 * Scrolls the page while an item is dragged near its top or bottom edge. dnd-kit does this itself, but not when the page is inside a shadow root
 * (the UXP shell), so it is switched off (`autoScroll={false}`) and done here. The sizes of the items are measured again after each step,
 * and whenever the page scrolls or the grid changes size, since dnd-kit does not know the page moved. Render it inside the `DndContext`.
 */
export const DragAutoScroll = ({
    pointerY,
    container,
    keys,
}: {
    /** The pointer's height in the window while dragging with a mouse or a finger; null for the keyboard. */
    pointerY: React.MutableRefObject<number | null>;
    container: React.RefObject<HTMLElement>;
    keys: string[];
}) => {
    const { active, measureDroppableContainers } = useDndContext();
    const dragging = !!active;
    const keysRef = useRef(keys);
    keysRef.current = keys;
    useEffect(() => {
        if (!dragging) return;
        let frame = 0;
        const tick = () => {
            const y = pointerY.current;
            if (y !== null) {
                const parent = scrollParentOf(container.current);
                const rect = parent instanceof Window ? null : parent.getBoundingClientRect();
                const top = Math.max(0, rect?.top ?? 0);
                const bottom = Math.min(window.innerHeight, rect?.bottom ?? window.innerHeight);
                let step = 0;
                if (y < top + EDGE_PX) step = -MAX_STEP_PX * Math.min(1, (top + EDGE_PX - y) / EDGE_PX);
                else if (y > bottom - EDGE_PX) step = MAX_STEP_PX * Math.min(1, (y - (bottom - EDGE_PX)) / EDGE_PX);
                if (step) {
                    const before = parent instanceof Window ? parent.scrollY : parent.scrollTop;
                    parent.scrollBy(0, step);
                    const after = parent instanceof Window ? parent.scrollY : parent.scrollTop;
                    if (after !== before) measureDroppableContainers(keysRef.current);
                }
            }
            frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [dragging, pointerY, container, measureDroppableContainers]);

    // The page also moves when the user scrolls with the wheel or a trackpad mid-drag, or when thumbnails finish loading and the rows change
    // height. dnd-kit cannot see either (it does not look inside shadow roots), so the sizes are measured again, at most once per frame.
    useEffect(() => {
        if (!dragging) return;
        let queued = 0;
        const measure = () => {
            if (queued) return;
            queued = requestAnimationFrame(() => {
                queued = 0;
                measureDroppableContainers(keysRef.current);
            });
        };
        const parent = scrollParentOf(container.current);
        parent.addEventListener("scroll", measure, { passive: true });
        if (parent !== window) window.addEventListener("scroll", measure, { passive: true });
        const resize = container.current ? new ResizeObserver(measure) : null;
        if (container.current) resize?.observe(container.current);
        return () => {
            cancelAnimationFrame(queued);
            parent.removeEventListener("scroll", measure);
            window.removeEventListener("scroll", measure);
            resize?.disconnect();
        };
    }, [dragging, container, measureDroppableContainers]);
    return null;
};
