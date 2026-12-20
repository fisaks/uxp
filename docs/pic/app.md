# PIC The App

## Pages

| Tab | Shows |
|---|---|
| Photos | the timeline, see [the library](./library.md#timeline) |
| Search | [search](./search.md) |
| Albums, Favorites, Tags | the sets described in [Organising](./organising.md), each opening onto a photo grid |
| Flashback | [the Flashbacks and the workbench](./flashback.md) |
| Library | tiles for the Guessed dates page (with the number waiting) and the Trash (with its photo count), and the scan and "Make all thumbnails and previews" buttons under them |

On a wide screen the tabs are a rail at the left, on a phone a bar at the bottom, where the last button, **More**,
opens a menu with Flashback and Library. Every page that lists photos uses the
same grid.

## Grid and selection

- A tap or click opens the viewer. A long press on a touch screen, or the Select button in the header, starts
  selecting; on a mouse a check circle shows on hover. Ctrl, Shift or Cmd click toggles one photo, and a Shift click
  selects the range from the last one. Esc cancels.
- While photos are selected a bar floats at the bottom: favorite (a heart, or the opposite when all are hearts),
  Tag, Album, Trash and More (Rotate left and right, Add to Flashback, and what the page adds, such as "Remove from album").
- Actions run at once and show a snackbar with Undo for a few seconds. Nothing asks "are you sure"; Trash and Undo
  take the place of it.

## Highlight

On the Photos page the ⋯ menu has **Highlight…**. The dialog lists the albums, tags and [Flashbacks](./flashback.md) (with a filter field); tick the
ones to mark and each gets a color, which a click on its swatch changes. Photos that are in a marked album or tag get a
border in its color in the grid. A photo in several marked sets gets one border split in equal slices, one color per set.

- The marks stay on until they are switched off, also after a reload; they are kept in the browser. While any is on, the
  header shows a chip with the colors: a click opens the dialog, its cross switches all marks off.
- The ⋯ menu of an album, tag or Flashback, on its page and on its tile in the Albums, Tags and Flashbacks lists, has the
  switch **Highlight in timeline** for that one set.
- A deleted album, tag or Flashback drops out of the marks by itself. Tagging a photo or adding it to an album updates the borders.
- Only the Photos page draws the borders.

## Viewer

The open photo is in the address: `?photo=<id>`, and `?info=1` while the information panel is open. Opening adds one
history entry and moving to another photo replaces it, so Back closes the viewer, and a reload or a link opens the same
photo again.

- The photo follows the finger or the mouse when dragged; a drag past a fifth of the width, or a flick, goes to the
  next or previous photo (across day borders). The arrow buttons and keys slide the same way.
- Pinch, the wheel, double tap (or click) and `+`, `-`, `0` (fit) and `1` (actual size) zoom, up to 6 times. Zoomed in,
  the arrows and drag move the photo. Above a small zoom the full-size image replaces the preview.
- `i` or the information button opens the panel (a column at the right, a sheet on a phone): caption, tags (add with
  the field or one of the most used tags, remove with the x, a tag opens its page), favorite, albums, date and where
  it came from, camera, size, turn, file and path.
- The bar at the top (back, heart, album, Delete, ⋯) fades after a few seconds; a tap on the photo brings it back.
  The ⋯ menu has the information, Rotate left and right, Fix red eye, Adjust, Show in timeline, a link to the original and the keys. Esc
  closes the viewer.
- Show in timeline closes the viewer and opens the Photos page scrolled to the photo, whose tile pulses a few seconds
  (the address holds `?locate=<id>` only while it scrolls).
- Photos in the Trash open in the same viewer without the editing buttons.

## Dates by hand

Photos whose date is only the file time are marked as guessed. The Guessed dates page (Library tab) shows them in the
photo grid; select some, press Set date, choose a day and save. See [the library](./library.md#when-a-photo-was-taken).
