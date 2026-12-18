# PIC The App

## Pages

| Tab | Shows |
|---|---|
| Photos | the timeline, see [the library](./library.md#timeline) |
| Search | [search](./search.md) |
| Albums, Favorites, Tags | the sets described in [Organising](./organising.md), each opening onto a photo grid |
| Library | tiles for the Guessed dates page (with the number waiting) and the Trash (with its photo count), and the scan button under them |

On a wide screen the tabs are a rail at the left, on a phone a bar at the bottom. Every page that lists photos uses the
same grid.

## Grid and selection

- A tap or click opens the viewer. A long press on a touch screen, or the Select button in the header, starts
  selecting; on a mouse a check circle shows on hover. Ctrl, Shift or Cmd click toggles one photo, and a Shift click
  selects the range from the last one. Esc cancels.
- While photos are selected a bar floats at the bottom: favorite (a heart, or the opposite when all are hearts),
  Tag, Album, Trash and More (Rotate left and right, and what the page adds, such as "Remove from album").
- Actions run at once and show a snackbar with Undo for a few seconds. Nothing asks "are you sure"; Trash and Undo
  take the place of it.

## Viewer

The open photo is in the address: `?photo=<id>`, and `?info=1` while the information panel is open. Opening adds one
history entry and moving to another photo replaces it, so Back closes the viewer, and a reload or a link opens the same
photo again.

- The photo follows the finger or the mouse when dragged; a drag past a fifth of the width, or a flick, goes to the
  next or previous photo (across day borders). The arrow buttons and keys slide the same way.
- Pinch, the wheel, double tap (or click) and `+`, `-`, `0` (fit) and `1` (actual size) zoom, up to 6 times. Zoomed in,
  the arrows and drag move the photo. Above a small zoom the full-size image replaces the 1600 px preview.
- `i` or the information button opens the panel (a column at the right, a sheet on a phone): caption, tags (add with
  the field or one of the most used tags, remove with the x, a tag opens its page), favorite, albums, date and where
  it came from, camera, size, turn, file and path.
- The bar at the top (back, heart, album, Delete, ⋯) fades after a few seconds; a tap on the photo brings it back.
  The ⋯ menu has the information, Rotate left and right, a link to the original and the keys. Esc closes the viewer.
- Photos in the Trash open in the same viewer without the editing buttons.

## Dates by hand

Photos whose date is only the file time are marked as guessed. The Guessed dates page (Library tab) shows them in the
photo grid; select some, press Set date, choose a day and save. See [the library](./library.md#when-a-photo-was-taken).
