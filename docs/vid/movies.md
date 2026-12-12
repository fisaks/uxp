# VID Movies, TV and Kids

Besides the home videos (`library.md`) VID lists films, TV series and children's films. They are played in the
same ways (browser, player tab, Chromecast, queues, playlists, groups). Posters, overviews and ratings come from
TMDB.

This product uses the TMDB API but is not endorsed or certified by TMDB.

## Configuration (BFF environment)

The variables of `library.md` apply. In addition:

| Variable | Required | Meaning |
|---|---|---|
| `VID_TMDB_TOKEN` | no | The TMDB read access token (themoviedb.org, Settings, API). Sent as a bearer token. Without it nothing is looked up and the items have no poster or overview. |

Set `VID_DATA_DIR` on a real host. The posters are cached in `<VID_DATA_DIR>/posters` and the copies of films
with another audio track in `<VID_DATA_DIR>/audio-remux` (see Audio tracks), and without it they are made again
after each time the temporary folder is cleared.

## The folders

Below `VID_MEDIA_ROOT` there is one folder for each category. The BFF lists only what is in them, and expects
files a browser and a Chromecast can play (h264 video with aac or Dolby audio in `.mp4` or `.m4v`). The converter below makes them.

| Folder | Category | Layout |
|---|---|---|
| `Movies` | `movies` | `Title (Year)/Title (Year).mp4`, or a loose file |
| `KidsMovies` | `kids` | Same as `Movies`. It is a tile of its own, not a filter. |
| `TvSeries` | `tv` | `Series/Season NN/Series - SxxEyy - Title.mp4` |

- A film's title and year are read from its folder name, else from the file name. Release tags and a `-N` suffix
  are cut away. Two files for the same film (same title, year and edition) are skipped, not guessed; a film split
  over several discs has to be merged by hand.
- **Editions.** Another cut of a film is another file in the same folder, named `Title (Year) - Label.mp4`
  (`Title (Year) - Director's Cut.mp4`), with its subtitles `Title (Year) - Label.<lang>.vtt`. The file without a
  label is the normal edition and is the default; it is never renamed. If it is deleted, the oldest remaining
  edition becomes the default (its file keeps its name). Existing films need no change.
- An episode needs the `SxxEyy` marker. The series is the top folder.
- A `Sample` folder, and files that are not video or subtitles (`.rar`, `.txt`, `.jpg`), are ignored.
- The scan runs when the BFF starts, and when the scan button on the home page is pressed, see `library.md`.
- The scan result (duration, size, width, height) is cached in `VID_DATA_DIR/movie-scan.json`. ffprobe runs only for
  files that are new or changed. An empty scan is never saved, so an unmounted drive keeps the cache.
- An item's `id` is `m` and the first 16 hex characters of the SHA-1 of its category and path. The `m` tells a film
  from a home clip, whose id has no prefix, so queues, playlists and groups hold both kinds in one list of ids.
  Moving or renaming a file makes it a new item.

## Subtitles

A subtitle is a WebVTT file next to the video whose name starts with the video's name: `Film.vtt`, `Film.1.vtt`,
`Film.sv.vtt`. A language code in the name gives the label ("Swedish"; two or three letters), else the label is
"Subtitles" (numbered when there are several), so name a file with its language to get a useful label.
`GET /api/movies/items/:id/subtitles/:index` returns one as `text/vtt`. The index is the place of the subtitle in
the list of the item, sorted by file name. Picture subtitles (DVD VobSub, Blu-ray PGS) cannot be shown as they are: the rip agent reads them into text (`rip-agent.md`), and the converter command below skips them.

**The kept subtitle.** An item has one kept subtitle per user (`subtitle` in the item, an index or null for none),
shared by every place that user plays the film (see Per-user choice). A film starts with it, and a pick in any of
them replaces it:

- the page player, its subtitle button or the menu of the video;
- the player tab, the same two, or the subtitle button of the player page in the main tab (`player-tab.md`);
- a Chromecast, the subtitle button of the player page (`casting.md`).

`PUT /api/movies/items/:id/subtitle {subtitle: index|null}` sets it. It is stored for the requesting user. A
subtitle that is not on the item any more (a file was removed) counts as none.

**Episodes.** For a TV series the choice is kept per series, not per episode (see Series choice below).

## Audio tracks

The scan lists the audio tracks of each file (`audioTracks`). The label is the language and the title the file gives
the track (`Swedish`, `Swedish · Director's commentary`), with the channel layout when it is not stereo
(`English (5.1)`). A track that names neither is `Unknown language (stereo)`, with its layout always, and tracks
with the same label are numbered (`Swedish 1`, `Swedish 2`). An MP4 keeps a language for a track but not a
title, so titles only show for files whose container has them. A browser plays the first track of
an MP4 and cannot switch, and neither can a Chromecast, so the track is chosen in the stream:

- `GET /api/movies/stream/:id?exp=...&sig=...&audio=N` streams track `N` (from 0). Without `audio`, or with 0, it is
  the file as it is. Another track is streamed from a copy of the film that holds only that track (`ffmpeg -c copy`,
  the first video stream and the one audio stream), made the first time and kept in
  `<VID_DATA_DIR>/audio-remux/<id>.<track>.<size of the file>.mp4`. A copy of a small film takes seconds, as nothing is encoded, and
  costs about the size of the film on disk; a Blu-ray takes minutes, see Switching audio on a big film. Two requests for the same copy share one ffmpeg run. A track the file
  does not have is a 404. A copy of a file that was changed stays in the folder: empty it now and then.
- `PUT /api/movies/items/:id/audio {audio: index}` sets the **kept audio track** of the requesting user (`audio` in the item, 0 until one
  is chosen), used by every place that user plays the film. It only saves the choice, at once; the copy is asked for
  with `POST /api/movies/items/:id/copies` first, see below. A Chromecast that plays the film from its own queue loads it again with the new
  track, from where it is. A group plays the film out on the track it had.
- The page player and the player tab have an audio button when the film has more than one track. It reloads the
  video on the new track at the same place. The player page of a Chromecast has one too.

### Switching audio on a big film

The copy of a Blu-ray takes about 10 minutes, so a switch cannot be a single request (a proxy gives up after a minute) and the film
cannot stop meanwhile. That is why the flow has several steps:

- `POST .../copies {audio, stereo}` starts the copy and returns at once. Copies run one at a time (two on one disk make both slow);
  progress follows as `movie_copy_state` over WebSocket. The percent is split over the steps: copy, index pass and, when
  `VID_SCRATCH_DIR` is set, the move to the copies folder, which is polled by file size.
- The film plays on in the old track. When the copy is made, the player (`useAudioSwitch`) saves the track with `PUT .../audio` and
  loads the film again at the same place. Switching is done by the page, so it only happens while the player page is open.
- **Watch now from the start** plays the new track at once, from the copy as ffmpeg writes it (the first request streams the growing
  file). Such a stream has no length and cannot be seeked. A browser loads the finished file at the next pause or seek
  (`useCopySwap`); a Chromecast does the same (`CastService.swapToFinishedCopy`): a cast that started on an unfinished copy is loaded
  again at the place at the next pause or seek once the copy exists. `PUT .../audio {fromStart: true}` reloads the TV from 0.
- `VID_SCRATCH_DIR` is there to make this faster. The copy reads the film from one disk and writes the growing file to another, and the
  index pass reads the scratch disk and writes the finished file to the copies folder, so no pass reads and writes the same disk. A
  scratch directory on an SSD is faster still. Without it everything happens on the library disk (a USB drive, for example).
- The copy is fragmented MP4 so it can be streamed while written, and a second pass adds the index (`global_sidx`) that Chrome needs
  to seek. Both facts are why a copy is made in two passes and the last moments of it show no progress.
- Two files per track: the plain copy (Cast and home theatre, Dolby passes through) and the stereo copy (browser without AC-3,
  a Chromecast set to stereo). The player asks for the one its device plays.

The converter keeps the tracks it keeps (see Converting), so a film made from a source with several languages has
them here.

### Surround audio

A Chromecast decodes AAC itself and plays it as stereo, also when the film has 5.1, so an amplifier shows two channels.
Dolby (AC-3 and E-AC-3) it passes on as it is, and the amplifier shows the surround. The converter therefore
keeps surround as Dolby (`audioTrackArgs` in `convert-plan.ts`, also used by the upload converter). For each kept track:

| Source track | In the file |
|---|---|
| AC-3, E-AC-3 | Copied as it is |
| aac with 2 channels or fewer | Copied as it is |
| Other stereo or mono | aac, 160k |
| More than 2 channels (DTS, DTS-HD, TrueHD, PCM, FLAC, aac) | AC-3 at 640k, 5.1 at most: 7.1 is mixed down to 5.1 |

A Chromecast cannot pass on TrueHD, DTS or DTS-HD, so Dolby 5.1 is the best this device can play. Lossless audio,
7.1 and Atmos are not kept: the disc is the master, and a better player is needed for them.

**Browser.** A browser plays AC-3 only when the system has a decoder, which many do not (Chrome on Linux, for one).
The player asks `canPlayType` and, when AC-3 is not supported, adds `&stereo=true` to the stream address.
The BFF then streams a copy made for it with the surround track as stereo aac (`-c:v copy -c:a aac -ac 2`, 160k, kept as `<id>.<track>.<size of the file>.st.mp4` in the same `audio-remux` folder). The first play waits until
the copy is made (about 30 to 80 s for a film), and the copy costs about the size of the film. A stereo or mono track that is not Dolby (AAC) is streamed as it is, also with `stereo`; a Dolby stereo track (DD 2.0) gets the copy, as the browser cannot play its AC-3. A Chromecast gets the same copy when its device is set
to **Stereo only** (see `casting.md`).

### Series choice

The kept audio track and subtitle of an episode are stored with its **series** (per user), as a language, not an index
(`audioLanguage`, `subtitleLanguage` under `series` in the user's entry of `playback-choice.json`). The same two routes are
used (`PUT .../audio`, `PUT .../subtitle` with an index): for an episode the BFF turns the index into the language of
that track and stores it on the series, so one pick in one episode applies to the whole series.

- Each episode takes the first track with that language (compared by language name, so the audio code `swe` and the
  subtitle file code `sv` match). If an episode has none, it plays the first audio track and no subtitles.
- Subtitle Off is kept for the series too (`subtitleLanguage: null`).
- A track without a language (`Unknown language`, or a plain `Episode.vtt` labelled "Subtitles") cannot be matched, so a
  pick of such a track is stored per episode, as for a film. Name subtitle files with a language (`.sv.vtt`) to get the
  series behaviour.
- An episode's own stored index is used only when the series has no language for that kind.

### Per-user choice

Audio and subtitle choices belong to the logged-in user, so two people can watch the same film or series with
different languages. They are kept in `playback-choice.json` in the cache folder (`homeVideoConfig.cacheDir`), per
user name: the choice of each item, the language of each series, and the user's default languages.

An item plays with the first of these that exists:

1. the user's own pick for the item (a subtitle pick of Off counts, and beats the defaults);
2. the user's language for the series (episodes only);
3. the user's **default** audio or subtitle language, if the file has a track in it;
4. the first audio track, and no subtitles.

**Defaults.** VID has a settings page that UXP shows under **My Settings** (the profile icon), in the VID entry of its
left menu. It sets the default audio language (**Movie default**, the first track of the file, or English, Swedish
or Finnish) and the default subtitle language (**No subtitles**, or one of the same). They apply to films and
episodes alike, below the item and series choices. `GET /movies/playback-defaults` and
`PUT /movies/playback-defaults {audioLanguage, subtitleLanguage}` (null for unset) are the routes behind it.
A small button on the Audio and Subtitles cards forgets what the user chose on single films, episodes and series
(`DELETE /movies/playback-choices/audio|subtitle`, 204), so the defaults apply everywhere again. The defaults stay.

**Chromecast.** A Chromecast plays with the choices of the user who pressed play (the BFF remembers that user per
device). A pick on the player page changes that user's choice and loads the film again only on the devices of that
user. Home videos have no tracks and no choice.

## Converting

`packages/vid-bff/src/movie/convert-movies.ts` is a command line tool. It reads a source folder (such as the
drive with the originals) and writes playable files to the folder of the category. The originals are not copied
into the library, so a redo is a rerun against the source.

```
pnpm tsx src/movie/convert-movies.ts --category movies|kids|tv --source <folder> --dest <folder> \
    [--only "Mad Max"] [--original-language kor] [--dry-run]
```

- A file whose video is already h264 keeps it (`-c:v copy`, with `-movflags +faststart`); everything else is encoded to
  h264 (CRF 20, medium). Cut films are merged into one file. The audio is decided per track, see Surround audio.
  Of the wanted languages (the original, English and Swedish; `--audio-languages` changes the
  last two) one track each is kept, the one with the most channels, and the original is the default. A film with
  several tracks takes the first one for the original, `--original-language` (three letters) names it instead. Use it
  with `--only`, as it counts for every film of the run. Chapters are dropped.
- Text subtitles become WebVTT: external `.srt` and MicroDVD `.sub` files, and text tracks inside the file
  (`<name>.<language>.vtt`). Text that is not UTF-8 is read as CP1252. MicroDVD files are timed with the frame
  rate of the video, as their own header is often wrong.
- Output is written as `.partial.mp4` and renamed when finished. A rerun skips what exists. Failures are counted
  and the exit code is 1.
- `--dry-run` lists what would be done. `VERBOSE=1` prints the ffmpeg output.

A film takes a few minutes to convert, a copy takes seconds.

The same plan (`convert-plan.ts`) is used for discs ripped by the rip agent (`rip-agent.md`).

## Subtitle downloads

Missing subtitles can be downloaded from OpenSubtitles.com (REST API). The BFF does it, as it has the network and
writes to the library.

| Variable | Required | Meaning |
|---|---|---|
| `VID_OPENSUBTITLES_API_KEY` | no | The API consumer key. |
| `VID_OPENSUBTITLES_USER` | no | The account name. |
| `VID_OPENSUBTITLES_PASSWORD` | no | The account password. |

Without all three nothing can be downloaded and the subtitle download icons are hidden. An item also needs a TMDB match.

- **Film:** the caption icon on the "Audio · Subtitles" line of the movie page lists the languages the film lacks. VID shows the candidates found
  (release, downloads, trusted, machine translated, hearing impaired) with the best match marked. Download the best
  match or pick one.
- **Series:** the caption icon on the "Audio · Subtitles" line of the series page queues a language for one season or the whole series, with the
  episode count shown first. VID picks the file (not machine translated, trusted, 25 fps, rating, downloads). Each
  episode row also has a caption icon and a sync icon for that episode.
- **Quota:** an account has a daily download limit (20 for a basic one), reset at midnight UTC. Searching costs
  nothing. Downloads wait in a queue, one at a time, and go on by themselves after the reset. The queue is on its own
  page, "Subtitle downloads" in the menu (also a home tile), and is kept in `<VID_DATA_DIR>/subtitle-downloads.json`. The raw files
  are cached 30 days in `<VID_DATA_DIR>/subtitle-cache`, so a retry costs no download.
- **Sync:** downloaded timing is often off against a PAL rip. VID fits `t' = a*t + b` so the cue starts match those of
  another subtitle of the item (English if there is one). A fit below 0.5 is not saved: the entry gets "Needs a look"
  and the fit is shown. An item with no other subtitle is saved as it is, with no fit.
- **Sync popup:** the clock icon next to the caption icon (and on each episode row) fixes the timing of a subtitle the
  item already has, by what the viewer hears. The popup has the film in a player, and the first and last lines of the
  subtitle (10 lines from each end, **Previous line** / **Next line** to skip credits and the like). Find the line in
  the film (**Go to**, -5 s, +5 s), pause where it is spoken and press **This line is spoken here**. With only the first
  line marked the subtitle is moved. With **The end is off too** the last line is marked as well and the subtitle is
  also stretched so both lines land right; **Fix PAL speed** fills in the last line from the first (a 25 fps rip of a
  23.976 fps film is 4 % shorter). The two lines must be at least a minute apart and imply a stretch of at most 15 %.
  **Apply** rewrites the `.vtt` file in place (no backup, so it can be done again) and the players load it again.
  Credits and ads in the first lines are not filtered out; skip them with the line buttons.
- **Edit text:** the sync popup has two tabs, **Sync** and **Edit** (the preview player is only on Sync tab). Edit lists
  every line of the subtitle, with a search box. Tap a line, change the text and **Save**; the times stay as they
  are. It works on any subtitle, also one read from a disc by OCR, so recognition errors can be fixed. A line cannot be
  saved empty. The file is rewritten at once and the players load it again. Timing is fixed on the Sync tab.
- **Origin and Remove:** a downloaded file has a `NOTE opensubtitles <file id>` line under `WEBVTT` (kept by sync and
  edit). A file without it (ripped, or put there by hand) counts as not downloaded. The caption icon dialog has two
  tabs, **Download** and **Remove**; Remove lists only the downloaded languages and deletes the `.vtt`, and the file id
  is remembered as rejected for that item and language (`rejected` in `subtitle-downloads.json`). The best match and
  the series queue skip it, the candidate list shows it as "Removed" and it can still be picked by hand. After Remove
  the language is missing again, so the Download tab replaces it. Ripped subtitles cannot be removed. Files downloaded
  before the marker existed need the line added by hand.
- **Tried:** a download with a fit below 0.5 stays on the queue page as "Needs a look". The next time the candidate
  list of that item (an edition counts as its own item) is opened, that candidate shows "Tried: fit 0.xx", and the best
  match skips it. It can still be picked. The mark goes when the entry is removed from the queue page.
- **Live notice:** a snackbar on the movie or series page tells when a download for it ends: saved (with the fit),
  saved without a fit check, or not saved (needs a look). Only downloads that finish while the page is open.
- The file is saved as `<video name>.<lang>.vtt` (encoding detected, SRT turned into WebVTT, ads and hearing-impaired
  tags removed). Each result is logged as `[Subtitles] ... fit 0.xx, saved|not saved`.

Subtitles are downloaded from OpenSubtitles.com. This application is not endorsed or certified by OpenSubtitles.

## TMDB

Right after the scan the BFF looks up every film and series that has no match yet, one request every 300 ms, and
stops at the first TMDB error.

- The search is in English. A match is taken only when the title is the same as the entry's title or original
  title (case, accents, punctuation and a leading "The" ignored) and the year, when the file has one, is within
  one year. An unsure match is left to the user.
- A film is searched among TMDB's films, then among its TV entries, as some films are only listed there.
  Episodes use the match of their series.
- The match is stored in `movie-tmdb.json` in the media root (not in `VID_DATA_DIR`), with the overview and the
  rating, so it is backed up with the videos and not fetched again. A not found is tried again at each start.
  A match the user cleared (`tmdbId: null`) is never looked up again.
- The details come with the same request (credits, release dates or content ratings, videos) and are stored with
  the match: tagline, runtime, certification (Finnish, else US), original language, trailer key, genres, the
  first 20 cast members (name and character, billing order), the directors of a film or the creators of a series,
  and for a series the network, first air date and the number of seasons and episodes. A match stored before
  the details existed is fetched again automatically at the next load, with the same 300 ms pause. So is one
  stored before the collection (`belongs_to_collection`, a film's TMDB collection such as a trilogy) was kept.
- The poster (342 px wide) is saved in `<VID_DATA_DIR>/posters`, and fetched again when the file is missing.
- There is no automatic refresh. The **Refresh from TMDB** button on the item page fetches the entry and the
  poster again.
- **Change TMDB entry** (**Pick TMDB entry** when there is none) opens a search. Pick a candidate, or *None of
  these* to stop the lookups. Candidates show the poster straight from TMDB, and TV entries are marked.
- The rating is a number from 0 to 10 with one decimal, shown with one decimal (7.0, not 7). Without a rating
  nothing is shown.
- The list and the item pages show the TMDB logo and the attribution text above, as the TMDB terms require.

## Editions

The list and the search show one tile for a film, the default edition. A film with one edition shows nothing
about editions. A film with two or more has a selector on its page (the unlabelled edition is shown as
**Theatrical**); playing, casting, the audio and subtitle choice and the runtime all follow the chosen edition,
and picking another edition closes the player. The poster, title, year and TMDB match belong to the film and stay
with the default edition. Each edition is its own item with its own id, and `GET /movies/items/:id` works for any
of them (the list has only the default edition, with `editions` set when there are two or more).

**Delete edition** under the selector asks for confirmation and moves the edition's file and subtitles to
`_trash` (removed after 30 days). When the default is deleted the page goes back to the list; the film keeps its
metadata and TMDB match under the new default. Deleting the last edition removes the film.

Editions come from ripping, see `rip-agent.md`.

## Edits

A title or year can be edited (`PATCH /api/movies/items/:id`), and the kept audio track and subtitle are set with
their own routes (stored per user, see Per-user choice). Only what was edited is stored, in `movie-metadata.json` in the media root. It is written like the labels of the home videos: debounced, atomic,
flushed on shutdown, and never written when it could not be read.

## Search

When `MEILI_URL` is set the items are indexed in `vid_movies`. The searched fields are, in this order, title,
series, year, collection, directors, creators, cast, genres and overview (so `terminator` finds the whole collection). Cast, directors, creators and genres can also be
used as filters. The index is replaced as a whole after a scan, after the TMDB lookups, and after an edit or a
changed match, and its settings are applied at every start of the BFF.

`GET /api/movies/search` returns the ids, best first, or 503 when search is off or failing. It takes `q`,
`person` and `genre`, and at least one of them. `person` and `genre` can be repeated (`?person=A&person=B&genre=X`)
and the values all have to match. A person matches when the name is in the cast, the directors or the creators
(the exact name as TMDB spells it). The words can be left out when there is a filter.

### In the app

The search box in the top bar shows a dropdown with **Home videos** and **Films and series**, and **Show all
results** opens the search page. A hit opens the film page, or the series page for an episode (several episodes
of a series are one hit).

The page `/search` takes `q`, `person`, `genre` and `scope` in its address. The words and each person and genre
are chips that are taken away one by one. The results are in sections **Films**, **Series**, **Kids** and
**Home videos**. A person or a genre filters films and series only, so the home videos are only searched by the
words, and are left out when there is a filter.

The actors, the director or creators and the genres on the film and series pages are links to this page
(`/search?person=` and `/search?genre=`).

### Searching in one library

When the search is made from Movies, Kids or TV (including the film and series pages), the address gets
`scope=movies`, `kids` or `tv` and only that library is shown. The page then has a switch with the name of the
library and **Everything**, which takes `scope` away and puts it back. From the other pages the search covers
everything. The dropdown always shows everything, but the hits of the library you are in come first, under its
name, and the rest under **Everywhere else**. On the page the library comes first too, then Home videos, then the
other sections.

## Pages

| Route (below the app's base path) | Page |
|---|---|
| `/` | The home page has a tile each for Movies, TV and Kids, with a poster mosaic and a count |
| `/movies`, `/kids` | A poster grid of the category, with a sort and a genre view, see Sorting and genres |
| `/movies/items/:id`, `/kids/items/:id` | A film: poster, year, runtime, rating, certification, the audio tracks and subtitles it has, tagline, genres, director, cast (10, **Show all** for the 20), trailer link, overview, player, cast picker, TMDB buttons |
| `/search` | The search results, see Search |
| `/tv` | A poster grid of the series, with the same sort and genre view. A series is sorted by, and listed under the genres of, its first episode, which carries what TMDB says of the series |
| `/tv/series/:name` | A series: overview, genres, creators, cast, network and first year, a line with the audio languages and subtitles that exist in its episodes (`Audio: English, Swedish · Subtitles: Swedish, English`, the most common first), **Play all**, and the seasons in order, each with **Play season** and its episodes. An episode that lacks a track most episodes have shows it as a note (`no Swedish subtitles`); normal episodes show nothing |

### Sorting and genres

The lists of films and series have a sort picker at the top right: **Title** (A to Z at first) or **TMDB score** (best
first at first), and an arrow that turns the direction. Items with no score come last in both directions. **All | Genres**
switches to a grid of genre tiles, each a dimmed mosaic of the best rated posters with the name and the count, and a tile
opens the items of that genre, which the sort picker also sorts. A genre that TMDB names as two (`Action & Adventure`) lists
the item under both, and `Sci-Fi` is `Science Fiction`. It is all done in the browser from the items the list already
has, so an item whose TMDB details are not fetched yet is in no genre.

### Collections

**All | Genres | Collections** (the last only when there is one) shows a tile per TMDB collection that has two or more
films in the category, in the same mosaic style as the genres. A tile opens the films in year order, in the address as
`?collection=<TMDB id>`. The film page has a row **Part of <collection>** with all the owned films of it, from Movies and
Kids both, linking to the collection view. A collection with one owned film is hidden in both places. Series have no
collection. Parts that are not owned are not shown.

The sort and the view are kept per category for the session (`sessionStorage`). The open genre is in the address as
`?genre=`, so Back from it goes to the genre tiles.

The player on a page starts at once and has a subtitle button, an audio button (when the film has more than one
track) and a speed button, besides the controls of the video. **Play all** and **Play season**
ask for a player and queue the episodes in order (see `queues.md`). Films and episodes can be added to queues and
playlists like clips, and a queue can mix both. Where an account stopped, **Continue** and the autoplay of the
next episode are described in `resume.md`.

## API

All routes need the login cookie unless noted. Everything is below `/api`.

| Route | Purpose |
|---|---|
| `GET /movies/items?category=` | The items, all when the category is left out |
| `GET /movies/items/:id` | One item, any edition |
| `DELETE /movies/items/:id` | Delete one edition of a film (file and subtitles go to `_trash`), 204 |
| `PATCH /movies/items/:id` | Set the title or year |
| `GET /movies/items/:id/tmdb-search?q=` | TMDB candidates for the picker |
| `PUT /movies/items/:id/match` | `{tmdbId, kind?}`: pick an entry, fetch it again, or `null` for no match |
| `GET /movies/items/:id/poster` | The poster (cached for a day by the browser) |
| `GET /movies/items/:id/subtitles/:index` | A subtitle as WebVTT |
| `PUT /movies/items/:id/audio` | `{audio}`: the kept audio track of the user, a Chromecast that plays the film loads it again |
| `PUT /movies/items/:id/subtitle` | `{subtitle}`: the kept subtitle of the user, an index or `null` |
| `GET/PUT /movies/playback-defaults` | The user's default audio and subtitle language, see Per-user choice |
| `DELETE /movies/playback-choices/:kind` | Forget the audio or subtitle chosen on single items and series, 204 |
| `GET /movies/search?q=&person=&genre=` | See Search |
| `POST /movies/items/:id/stream-link` | A signed link for playing the item, see `casting.md` |
| `GET /movies/stream/:id?audio=&stereo=` | No login, signed link, see `casting.md`. `audio` picks the track, `stereo=true` streams a surround track as stereo, see Audio tracks and Surround audio |
| `GET /movies/poster/:id`, `GET /movies/subtitle/:id/:index` | No login, signed link, see `casting.md` |
