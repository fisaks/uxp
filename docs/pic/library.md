# PIC Photo Library

## Configuration (BFF environment)

| Variable | Required | Meaning |
|---|---|---|
| `JWT_SECRET` | yes | Verifies the login cookie. |
| `MYSQL_PIC_DATABASE`, `MYSQL_PIC_USER`, `MYSQL_PIC_PASSWORD` | yes | The database. PIC is the first media app that keeps its data in MySQL, because what is added later (tags, albums) cannot be rebuilt from the files. The tables are created by migrations when the BFF starts. |
| `PIC_MEDIA_ROOT` | no | The folder that holds the photos. Without it the library is empty. |
| `PIC_TIMEZONE` | no | The time zone of the camera clocks, an IANA name. Default `Europe/Helsinki`. |
| `PIC_CACHE_DIR` | no | Where thumbnails and previews are kept. They can always be made again, so losing the folder costs only time. Without it a folder in the temporary directory is used. |
| `PIC_PUBLIC_BASE_URL` | no | How a Chromecast reaches the BFF, with the port (`http://pic.example:3061`). Without it casting is off. See [Slideshow and casting](./slideshow.md). |
| `PIC_AUD_URL` | no | The AUD server songs for a Flashback are fetched from (`http://host:3041`). Without it there is no music source. See [Flashback](./flashback.md). |
| `PIC_VID_URL` | no | The VID server a finished Flashback is sent to (`http://host:3051`). Without it a render ends with an error. |
| `PIC_EXTENSIONS_DIR` | no | A folder of extensions that add to PIC, for instance a music source for Flashback (see [Flashback](./flashback.md#music-sources)). Without it none are loaded. The folder must not be writable by the user PIC runs as. |
| `PIC_RENDER_DIR` | no | The working folder of the Flashback renderer (songs, chunks, the preview). Everything in it can be deleted. Defaults to `render` under the cache folder. |
| `PIC_TRASH_RETENTION_DAYS` | no | Days a photo stays in the Trash. Default 30, 0 keeps them for ever. See [Organising](./organising.md#trash). |
| `PIC_TRASH_WARN_COUNT`, `PIC_TRASH_WARN_MB` | no | The health check warns when the Trash holds more photos (default 50) or megabytes (default 500) than this. |
| `MEILI_URL` | no | Meilisearch, for [search](./search.md). Without it the search is off and the rest works. |

`exiftool` must be installed on the host (Debian and Ubuntu: `libimage-exiftool-perl`).

## The files

- PIC never changes a photo file: tags, captions, albums, dates and turns live in the database only. The one exception is emptying the [Trash](./organising.md#trash), which deletes the file.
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
4. `manual`: a date given in the app (the "Guessed dates" page, reached from the Library tab). Files are read-only, so
   the date lives in the database only; a scan never overwrites it. The page lists the `mtime` photos in the usual photo
   grid, ordered by path so a batch lies together; select some (shift-click for a range), press Set date, choose a day and save. They get noon of that day on the camera's clock.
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

Made with sharp, as WebP (the full size as JPEG), first by EXIF orientation and then by the turn the user gave the photo
([Rotate](./organising.md#rotate)):

| Size | Fits inside | Used for |
|---|---|---|
| `thumb` | 400 px | the grids |
| `preview` | 3840 px (a smaller photo is not enlarged) | the viewer, the slideshow and the Chromecast |
| `full` | not resized | zoom in the viewer. An unturned photo sends the original file; a turned one a JPEG made once and kept |

The file is `<PIC_CACHE_DIR>/<size>/<first 2 hex of hash>/<sha256>.webp`, with `_r90`, `_r180` or `_r270` before the
extension for a turned photo. They are made when first asked for; `POST /api/library/prefetch` (state with `GET`; the button "Make all thumbnails and previews" on the Library page) makes
all thumbnails and previews in the background. `GET /api/photos/:id/image/:size?v=<version>` answers with
`Cache-Control: private, max-age=1y, immutable`. The `v` parameter is what keeps the browser cache correct: it is the
file hash, followed by `-r90` and so on for a turned photo, so turning a photo gives it new URLs. The server does not
read `v`; it only has to be there. The file as stored is `GET /api/photos/:id/original`.

## Timeline

- `GET /api/timeline/days` lists every day with its photo count, newest first. `GET /api/timeline/days/:date` lists the
  photos of one day, oldest first.
- The page is a virtualized grid: the rows are made from the counts alone, and the photos of a day are fetched when
  its rows come into view.
- A month button opens a picker (year and month) that jumps there, and a scrub bar at the right edge, with a tick for
  each year, drags through the whole library. The day at the top is remembered for the browser tab, so a reload or
  coming back to the page lands in the same place.

The grid, the viewer and the other pages are described in [The app](./app.md).

## Not built yet

Upload from a phone, download of a selection, sharing, slideshow and casting, places on a map.
