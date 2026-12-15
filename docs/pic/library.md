# PIC Photo Library

## Configuration (BFF environment)

| Variable | Required | Meaning |
|---|---|---|
| `JWT_SECRET` | yes | Verifies the login cookie. |
| `MYSQL_PIC_DATABASE`, `MYSQL_PIC_USER`, `MYSQL_PIC_PASSWORD` | yes | The database. PIC is the first media app that keeps its data in MySQL, because what is added later (tags, albums) cannot be rebuilt from the files. The tables are created by migrations when the BFF starts. |
| `PIC_MEDIA_ROOT` | no | The folder that holds the photos. Without it the library is empty. |
| `PIC_TIMEZONE` | no | The time zone of the camera clocks, an IANA name. Default `Europe/Helsinki`. |
| `PIC_CACHE_DIR` | no | Where thumbnails and previews are kept. They can always be made again, so losing the folder costs only time. Without it a folder in the temporary directory is used. |

`exiftool` must be installed on the host (Debian and Ubuntu: `libimage-exiftool-perl`).

## The files

- The media folder is read-only for PIC: nothing is written to the photos, and tags are never written back into them.
- Layout: `YYYY/YYYY_MM_DD/photo.jpg`. Photos without a usable date go in `Undated/<source>/`. The layout is a
  convention, not a rule: the scanner reads any folder structure, and the date comes from the photo, not from the folder.
- Listed: `.jpg`, `.jpeg`, `.tif`, `.tiff`. Skipped: hidden files and folders and every other file type.
- A photo is identified by its path inside the media folder (`relPath`, compared case-sensitively, so `a.jpg` and
  `a.JPG` are two photos). Moving a file makes it a new photo.

## When a photo was taken

One resolver decides, in this order, and records which one won in `takenAtSource`:

1. `exif`: EXIF `DateTimeOriginal`. With an `OffsetTimeOriginal` (newer phones) that offset is used.
2. `filename`: a date and time in the file name (`20140119_202328`, `2014-01-19 20.23.28`).
3. `mtime`: the file's modification time. This is a guess; the photo stays on the timeline and is marked as guessed in
   the viewer.
4. `manual`: a date given in the app (the "Guessed dates" page, reached from the photo page). Files are read-only, so
   the date lives in the database only; a scan never overwrites it. The page lists the `mtime` photos by folder; pick
   some (or a whole folder), choose a day and save. They get noon of that day on the camera's clock.
   `GET /api/timeline/guessed` lists them, `POST /api/timeline/date` `{ ids, date }` sets the date.

EXIF times have no time zone, so they are read as the clock of `PIC_TIMEZONE`. The database column holds that clock
reading and the BFF turns it back into a real moment, so dates sent to the browser carry the right offset. A date before
1990 or in the future is not believed. The timeline groups photos by the day on the camera's clock.

## The scanner

`POST /api/library/scan` starts a scan and answers at once; `GET /api/library/scan` returns
`{ scanning, total, done, missing, error? }`. Only one scan runs at a time.

- Only new or changed files (path, size, modification time) are read. A rescan of an unchanged library takes seconds;
  a first scan of 9,000 photos about a minute.
- Per file: `exiftool` (date, camera, size, orientation, in batches of 200), the date resolver, and a SHA-256 of the content.
- Width and height are given as the photo is shown, after the EXIF orientation.
- Rows are never deleted: a file that has gone is only counted as `missing`.
- The same content in two files gives two rows; the hash is stored so duplicates can be found.

## Thumbnails and previews

Made with sharp, rotated by EXIF orientation, as WebP, fitting inside a square:

| Size | Fits inside | Used for |
|---|---|---|
| `thumb` | 400 px | the timeline |
| `preview` | 1600 px | the viewer |

The file is `<PIC_CACHE_DIR>/<size>/<first 2 hex of hash>/<sha256>.webp`, so a changed photo gets a new file.
They are made when first asked for; `POST /api/library/prefetch` (state with `GET`) makes all of them in the
background. `GET /api/photos/:id/image/:size?v=<sha256>` answers with `Cache-Control: private, max-age=1y, immutable`;
the `v` parameter is what keeps the browser cache correct. The original is `GET /api/photos/:id/original`.

## Timeline and viewer

- `GET /api/timeline/days` lists every day with its photo count, newest first. `GET /api/timeline/days/:date` lists the
  photos of one day, oldest first.
- The page is a virtualized grid: the rows are made from the counts alone, and the photos of a day are fetched when
  its rows come into view. A year and a month selection at the top jumps to a month and follows the scroll.
- A click opens the viewer: the preview full screen, arrow keys and swipe to the next and previous photo (across day
  borders), the neighbours loaded in advance, an information panel (path, date and where it came from, camera, size),
  and a link to the original.

## Not built yet

Zoom in the viewer, a link or back-button state for the open photo, tags, albums, search, upload from a phone, slideshow
and casting.
