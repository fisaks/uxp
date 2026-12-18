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
