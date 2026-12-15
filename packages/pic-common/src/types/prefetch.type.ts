/** Progress of making the thumbnails and previews of the whole library ahead of time. `failed` are files that cannot be decoded (BMP). */
export type PrefetchState = { running: boolean; total: number; done: number; failed: number };
