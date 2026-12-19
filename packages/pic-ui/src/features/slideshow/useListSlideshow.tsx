import { TimelinePhoto } from "@pic/common";
import React, { useState } from "react";
import { MenuEntry } from "../../common/ItemMenu";
import { Slideshow } from "./Slideshow";

/** A "Slideshow" menu entry for the tiles of a list page (albums, tags): it fetches the photos of the tile and plays them. Render `element` once on the page. */
export const useListSlideshow = (load: (id: number) => Promise<TimelinePhoto[]>) => {
    const [photos, setPhotos] = useState<TimelinePhoto[] | null>(null);
    const entry = (id: number): MenuEntry => ({
        label: "Slideshow",
        onClick: () =>
            void load(id)
                .then((loaded) => loaded.length && setPhotos(loaded))
                .catch(() => undefined), // an album that is gone: nothing to play
    });
    const element = photos && <Slideshow photos={photos} startIndex={0} onClose={() => setPhotos(null)} />;
    return { entry, element };
};
