/** One day of the timeline: `date` is `YYYY-MM-DD` on the camera's clock (PIC_TIMEZONE), `count` the photos taken that day. */
export type TimelineDay = { date: string; count: number };

/** A photo as the grid needs it. `sha256` is the version of its images and goes in the image URL (`?v=`) so the browser can keep them for good: the file hash, and the turn the user gave the photo when it has one. `width` and `height` are as shown, turn included. */
export type TimelinePhoto = {
    id: number;
    sha256: string;
    width: number | null;
    height: number | null;
    /** ISO time with the zone offset. */
    takenAt: string;
};

export type TimelineDayParams = { date: string };

/** A photo whose date is a guess (file time). `folder` is where it lies below the library root, so a batch can be picked together. */
export type GuessedPhoto = TimelinePhoto & { folder: string };

/** Gives the photos one day (`YYYY-MM-DD`, noon on the camera's clock) and marks the date as set by hand. */
export type SetPhotoDateRequest = { ids: number[]; date: string };
