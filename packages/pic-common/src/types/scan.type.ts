/** Progress of the library scan. `total` is the number of new or changed files this scan has to read, 0 when it is not known yet. */
export type ScanState = {
    scanning: boolean;
    total: number;
    done: number;
    /** Photos in the database whose file is gone, the scan never deletes rows. */
    missing: number;
    /** Set when the last scan stopped on an error. */
    error?: string;
};
