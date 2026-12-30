# PIC Flashback

A Flashback turns photos and music into a video: the photos in the order you choose, with slow movement and
cross-fades, optional title cards, and the songs underneath. The video is made on the server and sent to [VID](../vid/index.md) as a home
video, so it plays and casts like any other.

## Flashbacks and the one that is adding

Every Flashback is a project with a name (`Flashback <date>` until you rename it). One of them is **adding**: the one
"Add to Flashback" puts photos in, and the one the Flashback tab opens. It is marked **Adding here** on its tile.

- **New Flashback** starts an empty one and makes it the adding one. An empty adding Flashback is reused instead of
  leaving another empty one behind.
- Opening a Flashback (a tile, or the ▾ menu next to the name) makes it the adding one. An empty one left behind is
  deleted.
- **Copy as a new Flashback** copies the photos in order, the music, the seconds per photo, the effects and the quality
  into a new one (not the video or the preview) and makes it the adding one.

## Adding photos

"Add to Flashback" is in the selection bar (More on a phone), the viewer's ⋯ menu (key `M`), the ⋯ menu of an album, a tag,
the Favorites page and the Search page (all the results, up to 1000), and on a day's heading in the timeline. Photos
already in the Flashback stay where they are and new ones go to the end. Photos in the Trash are skipped.

When the Flashback the photos would go to already has a video, a dialog asks first: **Add to it** (the video becomes out of
date), **New Flashback** (start another and add there) or Cancel. After **Add to it** it does not ask again for an hour.

A snackbar says what happened ("Added 12 photos to Christmas") with Undo for just those photos. Nothing is added from the
Trash page.

## The Flashbacks page

Tiles like the Albums page, by name: the first photo as the cover, the number of photos and the length of the video.
A tile can carry a chip: **Video** when a video has been made, **Video out of date** when the Flashback has changed
since. (The chip is worked out in PIC and does not ask VID; a video deleted in VID shows until the Flashback is opened.)

The tile menu has Highlight in timeline, Rename, Copy as a new Flashback, Open the video (in VID, in the same tab) and
Delete. Delete asks first and leaves the video in VID. A click on a tile opens the workbench. The field at the top
filters the list, or creates a Flashback of that name.

On a phone the page is reached from **More** at the right of the bottom bar, which holds Flashback and Library.

## The workbench

On a wide screen the photos are at the left and the settings at the right; on a narrow screen (a phone, a tablet held
upright) they are two tabs, **Photos** and **Edit**. The header has the name, the ▾ menu to switch Flashback, and a ⋯
menu: Highlight in timeline, Rename, Copy as a new Flashback, Sort photos by date taken, Clear photos and music, Delete.

**Photos.** Drag one to a new place (a mouse starts at once, a finger after a short hold, and the page scrolls when
the photo is held near the top or bottom edge). The ✕ takes one out (on hover with a mouse, always on a touch screen).
A click opens it in the viewer, for zoom and the original.
**Selecting.** The circle in a photo's corner (on hover, always on a touch screen) or the tick button at the top starts
selecting; Shift-click picks a range. The bar has To start, To end and Take out (all with Undo); dragging one of the selected
photos moves them all as a block. Esc or the count in the bar cancels.

**In the viewer.** A photo opened from the workbench has two extra buttons in the top bar (and keys). **X** (or the
button) takes the photo out of the Flashback with Undo, and the viewer goes on to the next photo, so you can step through
and clean up. **C** is framing. The video is 16:9, so a landscape photo that is not 16:9 loses its edges: while you step,
a thin outline on the photo shows what the video keeps, and the top bar says "Custom crop" or "Whole photo" when you
changed it. C (or the crop button) starts the framing mode: swipe and zoom are off, the rest of the photo is dimmed, and
you drag the outline (or press where its centre should be; arrow keys move it, Shift for bigger steps). The bar at the
foot has **Crop** and **Fit whole photo** (all of it on a blurred, darker copy of itself, as a portrait is shown), Reset,
Cancel and Done (C or Enter). Esc cancels. Done saves, with Undo. A Fit photo moves like any other (a slow zoom or
pan, which hides a few percent at its extreme). Portraits are not framed.

**Music.** Add songs lists the music sources (AUD) with a search field. Songs play in the order shown (drag to
change), a song the source no longer has is marked Missing. The play button next to a song (in the search list, before you
add it, and in the project) lets you listen to it; the first play can take a moment when the source is slow, and the
song is then kept for the render.

**Timing.** Seconds per photo, 0.5 to 60. Empty means automatic: the music decides, and the photos and music end
together. With a number, the video is photos × seconds; music that is shorter loops, music that is longer fades out.
**Reshuffle effects** chooses new movements and transitions (the same seed always gives the same video).

## Chapter cards and style

A **card** is a title picture in the video, such as "Midsommar 2004" or "Thank you": it takes one slot like a photo, with
the same transitions, and it can be moved, taken out and undone like a photo. A card is only text (a title and an
optional line under it). Its look comes from the **style** of the Flashback, so the whole video looks alike.

- **Add chapter cards** makes them for you: an opening card (the name of the Flashback and the years it covers), a card
  before each chapter and an end card. Chapters follow the dates: years when the photos span more than two years,
  months when they span more than two months, otherwise days. A chapter with only a few photos gets no card. When most
  photos of a chapter are in the same album, the album name is the title and the date is the line under it. Dates are
  written in your language (My Settings, Language). It only adds cards where there is none yet, so pressing it again
  does nothing, and **Undo** removes what it added. When the photos are not in date order it first asks whether to sort
  them. On a wide screen the buttons are in the header; on a narrow screen they are in the ⋯ menu.
- **Remove all cards** takes every card out (with Undo).
- **One card by hand.** On a wide screen, point between two photos and press the **+** that shows; in the viewer, **N**
  (or the button) adds a card after the one you look at. In the selection bar, **Make chapter** puts a card before the
  first of the selected photos (they must be next to each other) and, when photos follow, one after the last. The new
  card starts with a suggested text and opens in the viewer ready for typing.
- **Editing a card.** Click it (a card tile has a small text icon), then **E** or Enter, or the edit button: Title and
  Subline, with a picture that follows what you type. Enter or Done saves, Esc cancels.
- **The end card** text is one setting for the whole install: an administrator sets it in the Control Panel, under
  Photo (`{name}` is the user's name, `{date}` the month and year in the user's language). Until then it says "Thank
  you" / "Made by {name}, {date}". Every Flashback gets that card and can change or remove it.
- **Style.** In the Edit panel the row **Style** shows the current look; **Change** opens twelve previews made from
  this Flashback's own text and photos. Classic (black, serif) is the default. A style is a font and a background:
  black, a colour, a gradient, paper, linen, film grain, or a blurred or darkened photo of the one next to the card
  (that background moves slowly, the others stand still). The style also gives the font and colour of the text over
  photos. It is offered once the Flashback has a card or some text over a photo.

### Text over a photo

A photo can have a short text over it, such as a name or a place. Open the photo in the viewer and press **T** (or the
text button): a bar at the foot has the text field and a small grid of nine squares for where the text goes (corners,
edges, middle; the filled one is chosen). The text shows over the photo as it will be in the video, in the font and
colour of the Flashback's style, and follows what you type and choose. **Enter** or **Done** saves; an empty text with
Done takes the text away; **Esc** or Cancel throws the change away. When the photo has a caption in the library, it is
offered as the starting text. A photo with text has a small subtitles icon on its tile (point at it to read the text).

- The text is outlined, so it reads on light and dark photos, and it stands still while the photo moves. In the video it
  either fades in after the transition into the photo and out before the next one, or stays for the whole slot and
  leaves with the transition. Which one is a seeded random choice by position, like the transitions; a photo shown
  for a short time always keeps its text for the whole slot.
- All texts of a Flashback look the same (the style); the size and the distance to the edge are fixed. Only the place
  is chosen per photo.
- A portrait photo, or a photo shown whole, is narrower than the video's frame, so on a phone part of the frame is off the
  screen. The viewer then shows the text inside the part that can be seen; the video always has it in the frame.
- Changing the text, its place or the style makes the preview and the video out of date.

### Frame and Effect

On the Edit tab, **Frame** puts the photos in a picture frame, and **Effect** fills the area outside the frame. Effect
is offered only when a frame is set, and it is **None** until you choose one: the Flashback never picks it for you.

- **Effect** opens one dialog with a tile per effect under the headings Winter, Spring, Summer, Autumn and Any time.
  The season most of the photos were taken in (60 % or more of the dated ones) comes first and its suggested effect has
  a star. Mixed or undated photos, or a suggestion the frame does not allow, star **Plaster wall**. Choosing a frame
  never changes the effect, and **OK** / **Cancel** keep or drop the choice, with Undo.
- Winter: Snow, Northern lights. Spring: Blossom. Summer: Dappled sunlight, Fireflies. Autumn: Autumn leaves, Rain.
  Any time: Warm lights, Plaster wall, Green wall, Striped wall.
- **In front of the frame** (Snow, Autumn leaves, Blossom) lets the nearest layer fall over the frame and the photo;
  it is shown at the foot of the dialog. The other effects are always behind the frame.
- A rectangle frame leaves little room, so it offers only None, Snow (over the frame), Dappled sunlight and the three
  walls.
- The first time an effect is used at a size (draft, 1080p or 4K) its pictures are drawn and kept, which can take from a
  few seconds to a minute or two (Northern lights the longest), so that first render is slower; later ones use the kept
  files.
  An effect adds up to about a half to the render time of a Flashback with a frame only.
- Changing the effect makes the preview and the video out of date.

### Preview and Render

| | Makes | Result |
|---|---|---|
| Preview | a small draft (640×360) | plays in the panel, **Enlarge** shows it at 1:1, 1.5×, 2× or full screen; stays in PIC, one per Flashback |
| Render… | the real video, 1080p or 4K | sent to VID as a home video, titled with the Flashback name, tag "Flashback", poster taken while the first photo shows; a new render replaces the old clip |

- 4K takes about 3.6 times as long and the file is about 2.8 times bigger; the dialog warns about that, and when most
  photos are smaller than a 4K frame (they are only enlarged).
- **Preview is out of date** shows when the photos, music, seconds or effects changed after the preview (the quality does
  not count: a preview is always small).
  **Undo changes** next to it puts them back to what the last preview was made from (it asks first, and it goes back
  to that one preview only).
- **Video is out of date** is the same for the rendered video; the link **Open the video in Video** goes to the clip.
- Renders run **one at a time** on the server, in a line shared by every Flashback. A waiting render says how many
  come before it. A preview goes ahead of full renders: it starts after the step the running render is in (a photo or
  a chunk), and the full render goes on afterwards.
- **Cancel** stops a render at once (a running ffmpeg is killed) and removes what it made; nothing is
  sent to VID. It is not offered while the video is being sent to VID.

## Undo

Clear, Sort by date taken, Reshuffle effects, taking out a photo or a song and moving a photo or a song each show a
snackbar with **Undo**. `Ctrl+Z` does the same while the snackbar shows. It reaches only the last action.

## Keys

| Key | Does |
|---|---|
| Arrow keys | move between photos (or songs) |
| Enter | opens the photo in the viewer |
| Space | picks up the photo; the arrow keys move it, Space or Enter drops it, Esc cancels |
| Ctrl+D | takes the photo or song out |
| Ctrl+Z | undoes the last change (while the Undo shows) |
| P | Preview |
| Shift+R | opens Render… |

`P` and `Shift+R` do nothing in a text field, a dialog, a menu or while the viewer is open.

## Highlight

A Flashback can be marked on the Photos page like an album or a tag: the **Highlight in timeline** switch in its menu, or
the **Highlight…** dialog on the Photos page. See [the app](./app.md#highlight).

# How it works

## The model

```mermaid
%%{init: {'themeVariables': {'lineColor': '#8b949e', 'arrowheadColor': '#8b949e', 'relationshipLabelColor': '#8b949e'}}}%%
erDiagram
    flashbacks ||--o{ flashback_photos : "photos in order"
    flashbacks {
        int id
        uuid createdBy "owner"
        string name
        bool active "one per user"
        int slotSec "null = automatic"
        int seed "effects"
        json songs "source, id, title, artist, durationSec, gainDb"
        int outputHeight "1080 or 2160"
        string vidClipId "last video in VID"
        string renderedSettingsHash "what that video was made from"
        string previewSettingsHash "what the preview was made from"
        json previewSnapshot "for Undo changes"
        string style "null = Classic"
    }
    flashback_photos {
        int id "item id"
        int flashbackId
        int photoId "null for a card"
        json card "title, subline; null for a photo"
        int position
        bool fit "whole photo on a blurred background"
        float focusX "centre of the 16:9 cut, null = middle"
        float focusY "same, vertical"
        json caption "text and place over the photo; null = none"
    }
```

- A row is an **item**: a photo or a card. A photo is in a Flashback once (unique on `flashbackId, photoId`); a card has
  no photo. Routes that move or order things work on item ids; take-out and framing still use the photo id. Photos
  from the library are never copied and a card is never a library photo, so cards do not show up in the library, search
  or the timeline.
- `caption` is `{ text, position }`, `position` one of nine places (`top-left`, `top`, `top-right`, `left`, `middle`,
  `right`, `bottom-left`, `bottom`, `bottom-right`; `bottom` is the default). It is one object so that a list of texts can
  come later without a new column. A caption belongs to the photo's row, so it is kept by Undo, Undo changes and Duplicate.
- A card is drawn by PIC, not stored: `GET /flashback/cards/:itemId/image/thumb|preview|full?v=` makes the picture from
  the text and the style (640, 1920 or 3840 wide), cached under the render directory by a hash of text, style and
  background photo. The style previews use the same drawing.
- Photos are links to the library, not copies. A photo in the Trash stays linked but is hidden, counted as "in the Trash",
  and ignored by timing and rendering.
- Every route that says "workbench" works on the user's **active** Flashback; the routes with an id work on any of the
  user's own. Nobody can read or change another user's Flashback (404).
- `pic_settings` holds the end card text (one row for the install).
- The two hashes are a fingerprint of photo ids and image versions (file and look), songs, seconds, seed, and cards, captions and style (only when a card or a caption exists, so older videos stay up to date) and, for the
  video only, the resolution. A Flashback is out of date when its fingerprint now differs from the stored one.
  Drafts and videos have their own fingerprint.

## Timing

Photos are the master and the music fills. With *n* photos and a total music length *M* (songs overlap by up to 2 s):

| Case | Seconds per photo | Video length *L* | Music |
|---|---|---|---|
| no songs | 4 (or the value typed) | n × slot | silent |
| automatic | M ÷ n, at least 0.5 | n × slot | ends together with the photos |
| typed, *L* < *M* | the value | n × slot | fades out over the last 3 s (or a quarter of *L*) |
| typed, *L* > *M* | the value | n × slot | the whole list starts over, overlapped by the crossfade; it fades out at the end unless it ends by itself |

All starts are rounded to frames (30 fps), so *L* is exactly *n* slots. `flashback-timing.ts` is pure and also feeds the
numbers shown in the panel.

## Rendering

```mermaid
%%{init: {'themeVariables': {'lineColor': '#8b949e', 'arrowheadColor': '#8b949e'}}}%%
flowchart LR
    P[photos in order] --> F[frames with sharp<br/>look applied, a bit larger than the video]
    F --> C[chunks: ffmpeg motion + transitions<br/>MPEG-TS, 12 photos or 3 at 4K]
    C --> J[final run: join chunks without re-encoding<br/>+ audio, mp4 faststart]
    S[songs from AUD] --> J
    J --> D[(draft: kept in PIC)]
    J --> V[(full: sent to VID, file deleted)]
```

- **Plan.** `flashback-render-plan.ts` turns the project into a list of ffmpeg runs without doing anything itself. The same
  seed always gives the same plan. Draft and full share it; only size and speed differ (draft 640×360 ultrafast, full
  1080p or 4K veryfast, 30 fps, H.264 high, AAC).
- **Look.** A landscape photo is cropped to 16:9 (around its focus point, the centre by default) and never enlarged; a portrait photo sits on a blurred, darker copy of
  itself. The motion is a slow pan or zoom (portrait: up or down) with sub-pixel steps, never the same one twice in a
  row. Between photos a transition is picked from a fixed set; its length is the shorter of 1 s and a third of the
  slot. Slots under 1.5 s have no motion and a plain fade.
- **Cards.** A card is a ready 16:9 frame at the output size (`flashback-card.ts` draws the background,
  `flashback-text.ts` the text with the bundled fonts in `pic-bff/assets/fonts`, all under the SIL Open Font License,
  licence files next to them). It takes one slot. A card on a photo background zooms slowly (1 to 1.05); other cards
  stand still. A card does not use the seeded random picks, so the photos get the same motions with or without cards.
  If the photo behind a card cannot be read the card is black and the log has a warning.
- **Text over photos.** `drawCaptionText` makes the text as a transparent picture cropped to the text and its outline
  (the style's font and colour; the outline is dark for light text and light for dark text; lines are aligned to the side
  of the place). In the render plan a clip with a caption has the picture as an extra looping input and an `overlay` at
  the place after the photo's motion and scaling (so the text stands still) and before the clip is trimmed (so chunk
  borders work). Fading in and out is an alpha `fade` on that input. The place table is one list, used by the render
  (`captionOverlayPlace`) and by the preview (`captionCorner`). A project without captions gets exactly the same
  ffmpeg arguments as before.
- **Chunks** keep memory bounded: 4K frames are large, so a chunk is 3 photos at 4K and 12 otherwise.
- **Audio** is one filter graph: songs fetched from AUD (their real length measured with ffprobe), their gain, crossfades,
  the loop and the final fade.
- **Queue.** One ffmpeg at a time for the whole server (`nice -n 10`), in a line shared by every Flashback and user. A
  waiting render of the same Flashback and kind is replaced by a newer request. A draft runs between the steps of a
  full render. **Cancel** sets a flag and kills the job's running ffmpeg; the render then stops with "Cancelled".
- **Progress** goes over the WebSocket (`flashback_subscribe`, `flashback_render`) to the owner's devices only.
- **After a full render** the file goes to VID in 8 MB chunks as the user who pressed Render, PIC sets the clip's title,
  date (of the first photo), tag "Flashback" and poster with two requests, and stores the clip id and the fingerprint. The
  earlier clip is deleted only after the new one is in. If naming fails, the new clip is removed again.
- **Effect files** (`backdrops/` in `PIC_RENDER_DIR`) are drawn by code on first use and kept: stills as PNG, loops
  as one looping H.264 file per effect and size (1 to 10 MB each). The file names carry a version, so a change of look
  redraws them once; at start the server removes files of an older version. A drawing that takes over 3 s is logged as
  a warning. A render draws one loop at a time, with limited ffmpeg threads, and Cancel kills it. The picker's tiles
  draw their own small copies (480 x 270) and are kept in `border-previews/` and `backdrop-previews/` for 7 days.
- **Files** are in `PIC_RENDER_DIR`: a scratch folder per render (`<id>-draft`, `<id>-full`), the fetched songs, the draft
  (`preview/<id>.mp4`, one per Flashback) and the full video until it is in VID. Scratch is removed when a render ends;
  at start the server removes leftovers and files older than 7 days.

## Calls to AUD and VID

```mermaid
%%{init: {'themeVariables': {'signalColor': '#8b949e', 'signalTextColor': '#8b949e', 'actorLineColor': '#8b949e', 'loopTextColor': '#8b949e', 'labelBoxBorderColor': '#8b949e'}}}%%
sequenceDiagram
    participant UI as Browser
    participant PIC as pic-bff
    participant AUD as aud-bff
    participant VID as vid-bff
    UI->>PIC: POST /flashbacks/:id/render
    PIC-->>UI: queued (progress then comes over the WebSocket)
    PIC->>AUD: GET /service/tracks/:id/file (service token)
    AUD-->>PIC: audio
    Note over PIC: ffmpeg
    PIC->>VID: POST /service/uploads (token with the user's name)
    loop 8 MB chunks
        PIC->>VID: PUT /service/uploads/:id?offset=N
    end
    PIC->>VID: poll until clipId, then PATCH clip, PUT poster
    PIC-->>UI: done (WebSocket)
```

The tokens are described in [Calls between apps](../uxp/platform-services.md#calls-between-apps); the routes in
[AUD](../aud/library.md#routes-for-other-services) and [VID](../vid/upload.md#uploads-from-other-services). The music
sources are looked up when the picker opens and, once, when the workbench opens (to mark songs that are gone as Missing).
The page itself never calls AUD or VID except to ask VID whether the video still exists (3 s limit, and a VID that does
not answer is not an error).

## Music sources

The picker, the search, the play button and the render only talk to a `MusicSource` (`flashback/music/music-source.ts`),
never to a particular source. AUD is built in (set `PIC_AUD_URL`). More sources can be added as
[extensions](../uxp/platform-services.md#extensions): PIC loads the extensions in `PIC_EXTENSIONS_DIR` when it starts,
after AUD, and hands each one a context (extension API version 1):

| In the context | Is |
|---|---|
| `registerMusicSource(source)` | adds a source; its `id` must not be taken (AUD is `aud`) |
| `logger` | `info`, `warn`, `error`, with the extension's id in front |
| `error(code, message?)` | an error PIC can show; `NOT_FOUND` from `get` or `fetchToFile` means the song is gone |
| `cacheDir` | a folder of its own under `PIC_RENDER_DIR`, for files that can be made again |
| `env` | the environment, for the extension's own settings |

A source has `search(q, limit?)`, `get(id)`, and `fetchToFile(id, dest)`, which writes the audio to `dest` and returns
`{ sizeBytes, gainDb? }`. A `gainDb` the source returns is used for a song that was stored without one. The picker lets the
user choose the source before searching, and results of different sources are never mixed.

## Routes

All need a login. `workbench` = the active Flashback.

| Route | Does |
|---|---|
| `GET /flashbacks`, `POST /flashbacks` | list all; start a new one |
| `GET /flashbacks/:id` | the detail (photos, songs, timing, video and preview state) |
| `POST /flashbacks/:id/open`, `/duplicate`; `DELETE /flashbacks/:id`; `PUT /flashbacks/:id/name` | switch, copy, delete, rename |
| `GET /flashback/workbench` | the active one; `?checkMusic=true` asks the music sources which songs are gone |
| `POST /flashback/workbench/photos`; `PUT .../photos/order`; `DELETE .../photos/:photoId` | add, order, take out |
| `PUT /flashback/workbench/items/order` | `{ itemIds }`: the order of photos and cards together |
| `POST /flashback/workbench/cards`, `/cards/remove`; `PUT .../cards/:itemId` | add cards (before an item or at the end), remove, edit the text |
| `POST /flashback/workbench/chapter-cards` | `{ locale, name, opening?, end? }`: make the chapter cards, returns the new item ids |
| `POST /flashback/workbench/card-suggestion` | `{ itemIds, locale }`: a suggested card text for those photos |
| `GET /flashback/cards/:itemId/image/:size`, `/draft/:size?title=&subline=` | the card picture; the draft shows typed text |
| `GET /flashbacks/:id/styles/:style/preview` | one style drawn with this Flashback's text |
| `GET/PUT/DELETE /settings/end-card` | the end card text (admin) |
| `PUT /flashback/workbench/photos/:photoId/caption` | `{ text, position }`: the text over the photo (empty text removes it) |
| `GET /flashback/workbench/caption-preview?text=&position=&v=` | the text as the video has it, a transparent 16:9 picture in the style of the active Flashback (`v` only keeps the browser from reusing an old one) |
| `PUT /flashback/workbench/photos/:photoId/framing` | `{ fit, focusX, focusY }` (fractions 0-1 or null): the photo's framing |
| `POST /flashback/workbench/songs`; `PUT .../songs/order`; `DELETE .../songs?source=&id=` | the same for songs |
| `PUT /flashback/workbench/settings` | seconds per photo, reshuffle or seed, resolution, style |
| `POST /flashback/workbench/clear`, `/restore-preview` | clear photos and music; back to the last preview |
| `GET /flashback/music/sources`, `/search`, `/audio?source=&id=` | music sources, search, and the song's audio for the play button (range requests) |
| `POST /flashback/workbench/render`, `/preview`; `POST /flashbacks/:id/render`, `/preview` | queue a render; 409 `INVALID_STATE` with no photos |
| `POST /flashbacks/:id/render/cancel`, `/preview/cancel` | cancel; 404 when none is queued or running, 409 while uploading |
| `GET /flashback/:id/preview.mp4` | the draft, with range requests, owner only |
