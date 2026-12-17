import { useCallback, useMemo, useRef, useState } from "react";

/** Which photos are selected, shared by every grid. */
export type Selection = {
    active: boolean;
    ids: ReadonlySet<number>;
    /** Enters select mode (no photo selected yet). */
    start: () => void;
    toggle: (id: number) => void;
    /** Shift-click: selects everything between the last toggled photo and this one (plain toggle when there is no earlier one). */
    selectRange: (id: number) => void;
    /** Takes several photos in or out at once, e.g. a whole day. */
    setMany: (ids: number[], on: boolean) => void;
    clear: () => void;
};

/** `resolveRange(fromId, toId)` lists the photos between two photos (both included) in the order the grid shows them. */
export function useSelection(resolveRange?: (fromId: number, toId: number) => number[] | Promise<number[]>): Selection {
    const [active, setActive] = useState(false);
    const [ids, setIds] = useState<ReadonlySet<number>>(new Set());
    const anchor = useRef<number | null>(null);
    const resolver = useRef(resolveRange);
    resolver.current = resolveRange;

    const start = useCallback(() => setActive(true), []);
    const toggle = useCallback((id: number) => {
        anchor.current = id;
        setActive(true);
        setIds((prev) => {
            const next = new Set(prev);
            if (!next.delete(id)) next.add(id);
            return next;
        });
    }, []);
    const setMany = useCallback((list: number[], on: boolean) => {
        setIds((prev) => {
            const next = new Set(prev);
            list.forEach((id) => (on ? next.add(id) : next.delete(id)));
            return next;
        });
    }, []);
    const selectRange = useCallback(
        (id: number) => {
            const from = anchor.current;
            if (from === null || from === id || !resolver.current) return toggle(id);
            void Promise.resolve(resolver.current(from, id)).then((list) => {
                anchor.current = id;
                setActive(true);
                setIds((prev) => new Set([...prev, ...list]));
            });
        },
        [toggle]
    );
    const clear = useCallback(() => {
        anchor.current = null;
        setActive(false);
        setIds(new Set());
    }, []);

    return useMemo(
        () => ({ active, ids, start, toggle, selectRange, setMany, clear }),
        [active, ids, start, toggle, selectRange, setMany, clear]
    );
}
