# PIC Organising Photos

Everything here is kept in the database. The photo files are never changed.

## Favorites

A favorite belongs to one account: two users have their own hearts. `PUT /api/photos/:id/favorite` `{ favorite }`
sets one, `PUT /api/favorites` `{ photoIds, favorite }` sets many, `GET /api/favorites` lists the account's own,
oldest first.

## Captions

A free text per photo, shared by everyone in the house. `PUT /api/photos/:id/caption` `{ caption }`; an empty text
clears it. A scan never touches it. The caption is searched, and shown in the information panel and, when there is one,
over the tile.

## Tags

A tag is a name, shared by everyone. Photos and tags are many to many.

- Tagging takes several names at once, for one photo or a selection: `POST /api/photos/tags` `{ photoIds, names }`.
  A name that does not exist yet is created.
- A tag that no photo carries any more is deleted. Untagging a photo removes only its link.
- `GET /api/tags` lists the tags with their photo counts and a cover; `GET /api/tags/:id/photos` the photos of one.
  The Tags page renames (`PUT /api/tags/:id`), deletes, merges into another tag (`POST /api/tags/:id/merge`) and
  untags a selection (`POST /api/tags/:id/untag`).

## Albums

An album is a named, hand-picked set of photos, also shared. A photo can be in many albums, and the order is by date.

- `POST /api/albums` creates, `PUT /api/albums/:id` renames, `DELETE /api/albums/:id` deletes the album only: the
  photos stay in the library.
- `POST /api/albums/:id/photos` `{ photoIds }` adds, `DELETE /api/albums/:id/photos/:photoId` removes one.
- The cover is the chosen photo (`PUT /api/albums/:id/cover`), otherwise the first by date.
- On the Albums page one field filters the tiles by name; a name no album has gets a Create button (a + button on a phone,
  Enter works too). The Tags page has a filter only: a tag is made on a photo, never on its own.

## Rotate

Some cameras write "normal" orientation into photos taken sideways, so no software can tell. A photo can be turned by
hand: `POST /api/photos/rotate` `{ photoIds, angle }` with `angle` 90 (clockwise), -90 or 180. The angle is added to the
turn the photo already has, kept as `rotation` (0, 90, 180 or 270) in the database. The file is not touched, and a scan
keeps the turn.

The thumbnails, previews and the zoom image are made with the turn applied, and the width and height the API gives are
the turned ones. The image URLs carry the turn in `v` (see [the library](./library.md#thumbnails-and-previews)), so the
browser fetches the new images at once. "Open the original" shows the file as it is stored.

## Red eye

A flash can turn a pupil red. In the viewer (More > Fix red eye, or the R key) a tap on an eye fixes it. Like a turn, it only
changes how the photo is shown: the fixes are kept as a JSON list `redEye` in the database, the file is not touched, and a
scan keeps them.

- `POST /api/photos/:id/redeye` `{ x, y, r?, strength? }` adds one fix. `x` and `y` are the tap as fractions of the photo as
  shown. The server finds the red area nearest to the tap (not further than 3 % of the long side, so red skin around the eye is
  not taken along) and keeps it as a circle. When nothing red is there the answer is UNPROCESSABLE with reason `NO_RED_EYE`.
- With `r` (a fraction of the long side) the circle is the size the user chose and nothing is searched: everything warm in it
  is darkened, for a pupil that is not clearly red. The size control only shows with a mouse, where the pointer shows where
  the circle lands; on a touch screen it is always Auto.
- `strength` is -2 (very gentle) to 2 (strongest), 0 is normal. A stronger fix also takes pinker pixels and a bigger margin
  around the red area.
- `DELETE /api/photos/:id/redeye/last` takes back the last fix (Undo, Ctrl+Z, repeatable) and `DELETE /api/photos/:id/redeye`
  takes back all of them (More > Remove red-eye fixes). Unlike Adjust, this history is kept by the server.

A fix is stored in the photo as the EXIF orientation shows it (before the turn the user gave), so a later turn does not move
it. The red is taken out in proportion to how red a pixel is, towards neutral, with a feathered edge; a white catch-light
stays. The images are made with the fixes applied and cached under a name that carries a hash of them, like the adjustment;
the cached images of a look the photo left are deleted. Zoom in before tapping for a better hit.

## Adjust

Brightness, contrast, warmth and sharpness of a photo (viewer: More > Adjust, or the E key). Like a turn, it only changes
how the photo is shown: the settings are kept as `adjust` in the database (a JSON object with the ones that are not 0), the
file is not touched, and a scan keeps them.

| Setting | Range | What it does |
|---|---|---|
| `brightness` | -100 to 100 | A gamma curve: lifts the shadows most and leaves the brightest tones alone, so a white tablecloth stays white. |
| `contrast` | -100 to 100 | Around the middle tone. |
| `warmth` | -100 to 100 | More red and less blue (or the opposite), up to 25 %. A strong colour cast is only eased, not removed. |
| `sharpness` | 0 to 100 | Sharpening; the radius grows with the value and is a share of the photo (0.8 to 1.5 px on a 2272 px image), so every size looks alike and a large photo still shows it fitted to the screen. Judge it at 100% (key 1). Helps a slightly soft photo; a blurred one only gets halos. |

- `PUT /api/photos/:id/adjust` sets them; an empty body takes the adjustment away.
- `GET /api/photos/:id/adjust/auto` suggests settings and saves nothing. Auto only suggests a brightness, and only
  for a dark photo (average tone under 0.30): it aims at 0.35 and lifts at most +40, so a dark scene (evening, indoors) stays
  a dark scene. A bright photo gets nothing. The Tips button in the panel has short advice on each slider.
- `GET /api/photos/:id/adjust/preview?brightness=..` is a 1200 px image of settings that are not saved, for while a
  slider moves. It is made on each request and not cached.

The images are made once with the adjustment (and the red-eye fixes) applied on the photo's own colours, then turned and
cut to size, and cached under a name that carries a hash of the settings; the URLs carry it in `v`, so the browser
fetches the new images at once. Brightness, contrast and warmth are one lookup table per colour channel and one pass over
the pixels, about 0.3 to 0.7 s more on the first view of a photo. At most three photos are decoded at a time. The full-size
image is only the stored file when the photo has no turn, no red-eye fix and no adjustment. When the settings change, the
cached images of the old ones are deleted.

In the viewer the panel previews the sliders while they move and saves when they are let go. Auto, Undo (Ctrl+Z, kept in
the browser while the panel is open), Reset and Hold: before (the photo without the adjustment, at the same size) are
there too. On a touch screen the buttons are icons and the photo moves up above the panel.

## Trash

Delete in the app only moves a photo to the Trash (a soft delete: `deletedAt` is set). A photo that is in an album, has a tag or is
the favorite of any user is confirmed first (`POST /api/photos/trash-impact` `{ photoIds }` counts them); other photos go
at once. Either way Undo and the Trash page bring it back.

```mermaid
stateDiagram-v2
    [*] --> Library
    Library --> Trash: Delete
    Trash --> Library: Restore, Undo
    Trash --> [*]: Delete now, Empty the Trash, or older than the retention
```

- A photo in the Trash is left out of the timeline, search, tags, albums and favorites. Its links are kept, so
  Restore brings back its tags, albums and hearts as they were.
- `GET /api/trash` lists it, last deleted first. `POST /api/photos/trash`, `POST /api/trash/restore` and
  `POST /api/trash/purge`, each with `{ photoIds }`.
- Deleting for good removes the original file, its cached images and the database row (and so its tags, albums and
  favorites). A file is only deleted when it is a plain file inside the media folder: a path that leaves it or goes
  through a symlink is refused. A photo whose file cannot be deleted keeps its row, and the error is reported.
- A daily clean-up (the first one a minute after the BFF starts) deletes what has been in the Trash longer than
  `PIC_TRASH_RETENTION_DAYS` (default 30). With 0 the clean-up is off.
- A scan does not bring a trashed photo back, and a trashed photo whose file is still there is not read again as new.
- `GET /api/status` includes the Trash (count, bytes, oldest, limits, the last clean-up error). The platform health
  check warns when it holds more than `PIC_TRASH_WARN_COUNT` photos or `PIC_TRASH_WARN_MB` megabytes, or when the
  clean-up failed.
