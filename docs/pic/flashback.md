# PIC Flashback

A Flashback turns photos and music into a video: the photos in the order you choose, with slow movement and
cross-fades, and the songs underneath. The video is made on the server and sent to [VID](../vid/index.md) as a home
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

**Music.** Add songs lists the music sources (AUD) with a search field. Songs play in the order shown (drag to
change), a song the source no longer has is marked Missing.

**Timing.** Seconds per photo, 0.5 to 60. Empty means automatic: the music decides, and the photos and music end
together. With a number, the video is photos × seconds; music that is shorter loops, music that is longer fades out.
**Reshuffle effects** chooses new movements and transitions (the same seed always gives the same video).

### Preview and Render

| | Makes | Result |
|---|---|---|
| Preview | a small draft (640×360) | plays in the panel, **Enlarge** shows it at 1:1, 1.5×, 2× or full screen; stays in PIC, one per Flashback |
| Render… | the real video, 1080p or 4K | sent to VID as a home video, titled with the Flashback name, tag "Flashback", poster taken while the first photo shows; a new render replaces the old clip |

- 4K takes about 3.6 times as long and the file is about 2.8 times bigger; the dialog warns about that, and when most
  photos are smaller than a 4K frame (they are only enlarged).
- **Preview is out of date** shows when the photos, music, seconds, effects or quality changed after the preview.
  **Undo changes** next to it puts them back to what the last preview was made from (it asks first, and it goes back
  to that one preview only).
- **Video is out of date** is the same for the rendered video; the link **Open the video in Video** goes to the clip.
- Renders run **one at a time** on the server, in a line shared by every Flashback. A waiting render says how many
  come before it. A preview goes ahead of full renders: it starts after the step the running render is in (a photo or
  a chunk), and the full render goes on afterwards.
- **Cancel** stops a render after its current step ("Cancelling after this step…") and removes what it made; nothing is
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
