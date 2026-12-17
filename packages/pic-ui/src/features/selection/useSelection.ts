import { useCallback, useMemo, useState } from "react";

/** Which photos are selected, shared by every grid. */
export type Selection = {
    active: boolean;
    ids: ReadonlySet<number>;
    /** Enters select mode (no photo selected yet). */
    start: () => void;
    toggle: (id: number) => void;
    /** Takes several photos in or out at once, e.g. a whole day. */
    setMany: (ids: number[], on: boolean) => void;
    clear: () => void;
};

export function useSelection(): Selection {
    const [active, setActive] = useState(false);
    const [ids, setIds] = useState<ReadonlySet<number>>(new Set());

    const start = useCallback(() => setActive(true), []);
    const toggle = useCallback((id: number) => {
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
    const clear = useCallback(() => {
        setActive(false);
        setIds(new Set());
    }, []);

    return useMemo(() => ({ active, ids, start, toggle, setMany, clear }), [active, ids, start, toggle, setMany, clear]);
}
