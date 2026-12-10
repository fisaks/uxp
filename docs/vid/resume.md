# VID Resume and Autoplay

VID remembers, for each logged-in account, where it stopped in a film, an episode or a home video clip, and
goes on from there. A series can go on with the next episode by itself. The place is the users own: two
users watching the same series do not disturb each other.

## What is saved

An entry is `{itemId, positionSec, durationSec, deviceId, updatedAt}`. `deviceId` is where it was playing: a
Chromecast, a group, the player tab (`player-tab`) or the inline player of a page (`inline`).

- Less than 10 s into an item is not saved, and an older entry stays.
- At 90 % watched, or at the natural end, the item counts as finished and the entry is removed. A stop
  or an error before that keeps the entry.
- For an episode the store also keeps the episode played last of each series (by series name), because a
  finished episode has no entry and the series page still has to know where to go on.
- The data is `resume.json` in the cache folder (`homeVideoConfig.cacheDir`), `{users: {name: {entries,
  lastEpisode, seriesAutoplay, autoplayNext}}}`, written debounced like the other stores and flushed on stop.

## Who reports

| Where it plays | Reported by |
|---|---|
| Chromecast, group | The BFF, from the cast session: about every 10 s while playing, once on pause, and when the session ends without reaching the end |
| Player tab, inline player | The browser, `PUT /resume/:itemId {positionSec, durationSec, deviceId}` (204): every 10 s, on pause, on end and when the player is closed |

The account of a Chromecast session is the last user who started it or edited its queue. Play, pause and seek
by someone else do not change it. A group member has no account of its own, the group records for the account
that started it. A tab that is closed loses at most the last 10 s.

Reports change the state, so the BFF broadcasts `resume_state` on the `resume` WebSocket topic (at most once a
second), and the pages of the same account ask for the state again.

## Continue

`GET /resume` returns `{entries (latest first), lastEpisodes, seriesAutoplay, autoplayNext}` for the account.

- **Film and clip pages** show **Continue** when an entry exists. Opening the page does not seek: playing
  starts from the beginning until **Continue** is used.
- **Series page** shows **Continue S2E4** before **Play all**: the episode left off at, or the one after the
  last finished episode, queued to the end of the series (specials, season 0, are skipped unless the start is one).
  **Play all** queues every episode, specials included, from the first. Neither depends on the autoplay setting
  when it plays on a Chromecast, a group or the tab. Played on **This page**, the countdown to the next episode does
  follow the setting.
- **Home page**: a **Continue** tile with the name and poster of the latest item, opening its page, and, when more
  than one item is started, a **Continue watching** tile with the count that opens a page with every started item (one
  per series, latest first) and their progress.
- **Removing** an item from the list: the ✕ on its tile on that page, or **Remove from Continue watching** in the
  3-dot menu of the film or series page (shown only while the item is on the list). A film or clip loses its entry
  (on a film with editions, the edition that is shown). A series loses the entries of all its episodes and its
  last-episode place, so the tile does not come back and the series page offers no **Continue**. Playing again
  starts a new entry. Other devices of the account update through `resume_state`.

**Continue** always asks where to play, in a **Continue on** menu: This page, Player tab, groups and
Chromecasts. The device it last played on is first and marked "Played here last", and a device that is busy is
marked "Playing something". After a finished episode no device is known, so nothing is first. Picking one
starts a queue `replace` with `positionSec` (`queues.md`).

## Autoplay of the next episode

A per-row play or cast of an episode follows the series' autoplay setting, else the default of the account, which is **on** until the account turns it off:

- On: the queue is the episode and those after it to the end of the series, and it replaces the queue of the
  player. A Chromecast, group or tab goes on by itself, without a countdown. The inline player ends with an
  8 s countdown overlay (`Next: S1E3 Title in 8`, **Cancel** for that session) and then loads the next episode.
- Off: that episode only.
- The last episode just ends.

The setting is a switch in the 3-dot menu of the series page, per account and series
(`PUT /series-autoplay {series, autoplay}`, 204; `null` goes back to the default of the account). The default of the account is a switch in
the Video entry of My Settings (`PUT /autoplay-next {autoplay}`, 204), and a choice on a series wins over it. A small button on that card forgets the choices on single series
(`DELETE /series-autoplay`, 204).

## Full screen

The frame around the video goes full screen, not the bare `<video>`, so the countdown overlay stays visible and
the next episode stays in full screen. The native full screen button is hidden where the browser allows
(Chrome); the player has its own. Firefox and Safari keep their native button and lose full screen on the next
episode. A browser without full screen for other elements (iOS) is not handled.

## API

| Route | Purpose |
|---|---|
| `GET /resume` | The state of the account |
| `PUT /resume/:itemId` | The browser reports a position, 204 |
| `DELETE /resume/:itemId` | Takes a film, clip or series (by any of its episodes) off the continue, 204 |
| `PUT /series-autoplay` | Set or clear the autoplay of a series, 204 |
| `DELETE /series-autoplay` | Forget the autoplay set on single series, 204 |
| `PUT /autoplay-next` | Set the default autoplay of the account, 204 |
