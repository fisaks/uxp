import { useState } from "react";

const KEY = "pic.compactList";

/** "Compact list" (short days share a row): a per-browser choice, off by default. */
export const useCompactList = (): [boolean, (value: boolean) => void] => {
    const [compact, setState] = useState(() => localStorage.getItem(KEY) === "1");
    return [
        compact,
        (value) => {
            localStorage.setItem(KEY, value ? "1" : "0");
            setState(value);
        },
    ];
};
