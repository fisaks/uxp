# VID System Page and Health

The System page shows how the video server is doing: disk space, the size of the caches, the library, the tools
it needs and the background work. A small System tile at the end of the home grid shows the media disk and the
first problem, and opens the page. The UXP header health indicator is fed from the same data.

## Server status

`GET /system` answers `VidSystemStatus` (`status.type.ts` in vid-common). `GET /status` stays light and is
only used for the availability checks of the pages.

| Field | Source |
|---|---|
| `disks` | free and total space of the media folder, the data folder (`VID_DATA_DIR`) and the scratch folder (`VID_SCRATCH_DIR`, only when set); `available: false` when it cannot be read |
| `audioCache` | size of the audio copies (`<cacheDir>/audio-remux`) against their limit (`REMUX_MAX_BYTES`) |
| `trashBytes` | size of the trash |
| `ffmpegAvailable`, `ffprobeAvailable` | whether the tools run |
| `tmdbConfigured`, `searchAvailable` | whether TMDB is set up and the search service is reachable |
| `library` | number of films, kids films, series and home videos |
| `startedAt` | when the server started |

The audio cache size, the trash size and the tool check are cached for a few minutes so a poll does not walk
the folders. The trash size is kept until something is moved to the trash or purged, or the server restarts.

## The page

Reached from the menu. Sections: Disks, Library, Tools, and Background work (audio copies in progress and
failed, subtitles queued and needing attention, rip agents). The failed copies and the subtitles needing
attention are shown only here, they are not health items.

`DELETE /system/trash` empties the trash. The page has an Empty trash button for admins only.

## Health items

`health.html` is a page UXP keeps open in the background (`healthEntry` in the UXP config of the app). It polls
`GET /system` every 60 seconds and reports the items below.

| Item | Severity |
|---|---|
| `vid-server` | error when the request fails, since the server cannot report its own death; nothing is reported until the first answer |
| `media-disk`, `data-disk`, `scratch-disk` | error when unreadable, or under 2 % or 10 GB free; warning under 10 % or 50 GB free; the scratch disk only when set |
| `tools` | error when ffmpeg or ffprobe is missing |

When the server is down only `vid-server` is reported, the rest is not known. A rip agent being offline is
not reported, it is normal. TMDB and the search service have no item.
