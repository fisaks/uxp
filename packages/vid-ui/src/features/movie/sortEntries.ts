export type SortField = "title" | "rating";
export type SortDirection = "asc" | "desc";

export type Sort = { field: SortField; direction: SortDirection };

export const DEFAULT_SORT: Sort = { field: "title", direction: "asc" };

/** The direction a field starts in when it is picked: the best score first, A to Z for the title. */
export const defaultDirection = (field: SortField): SortDirection => (field === "rating" ? "desc" : "asc");

/** The entries sorted. Those with no rating come last in both directions, and the title breaks a tie. */
export const sortEntries = <T extends { name: string; item: { rating: number | null } }>(entries: T[], { field, direction }: Sort): T[] => {
    const sign = direction === "asc" ? 1 : -1;
    return [...entries].sort((a, b) => {
        if (field === "rating") {
            const [ra, rb] = [a.item.rating, b.item.rating];
            if (ra === null || rb === null) {
                if (ra !== rb) return ra === null ? 1 : -1;
            } else if (ra !== rb) {
                return sign * (ra - rb);
            }
            return a.name.localeCompare(b.name);
        }
        return sign * a.name.localeCompare(b.name);
    });
};
