const KEY = "pic.flashbackAddTo";
/** How long one "yes, add to this one" holds, so a second batch of photos does not ask again. */
const CONFIRM_MS = 60 * 60 * 1000;

/** The user said "add to it anyway" for a Flashback that already has a video; true while that is fresh. */
export const addConfirmedFor = (flashbackId: number): boolean => {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { id: number; until: number } | null;
        return !!saved && saved.id === flashbackId && saved.until > Date.now();
    } catch {
        return false;
    }
};

export const confirmAddTo = (flashbackId: number): void => {
    try {
        localStorage.setItem(KEY, JSON.stringify({ id: flashbackId, until: Date.now() + CONFIRM_MS }));
    } catch {
        // Without storage it just asks every time.
    }
};
