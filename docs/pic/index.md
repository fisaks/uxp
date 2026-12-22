# PIC Documentation

PIC is the photo remote app. It reads a folder of photos into a database and shows them on a timeline, in a full-screen
viewer, and lets the house tag, caption, favorite, sort into albums, turn, search and delete them. The files are never
changed.

These are internal notes on how it works and how it is set up. Field-level behaviour is documented in the code.

---

## Documents

- [Photo library](./library.md): the folder, settings, dates, the scanner, thumbnails and previews, the timeline
- [Organising](./organising.md): favorites, captions, tags, albums, rotate, adjust and the Trash
- [Search](./search.md): what is searched, the query syntax (words, phrases, OR, minus), suggestions
- [The app](./app.md): the pages, the photo grid and selection, the viewer
- [Flashback](./flashback.md): photos and music made into a video: the Flashbacks, the workbench, preview and render, Undo, the keys, and how it works (model, timing, rendering, routes)
- [Slideshow and casting](./slideshow.md): the browser slideshow, casting to a Chromecast, the cast bar

---

## See also

PIC is a remote app of the platform: how a remote app is built and loaded is described in
[the platform documentation](../uxp/index.md). The other media apps are [AUD](../aud/index.md) (music) and
[VID](../vid/index.md) (video).
