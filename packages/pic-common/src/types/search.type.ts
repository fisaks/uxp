/** The Meilisearch index of the photos. */
export const PIC_SEARCH_INDEX = "pic_photos";

/** The document of a photo in the search index. `id` is the photo id as text. */
export type PhotoSearchDoc = {
    id: string;
    caption: string;
    tags: string[];
    albums: string[];
    /** The folder below the library root. */
    folder: string;
    cameraModel: string;
    /** `2024`, `July` and `2024-07-15`, on the camera's clock. */
    year: string;
    month: string;
    date: string;
};

export type PhotoSearchQuery = { q: string };
