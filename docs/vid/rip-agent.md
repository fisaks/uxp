# VID Disc ripping (the rip agent)

Films and series on discs are ripped, converted and filed by a small program on a Windows computer with a disc
drive, the **rip agent** (`disc-rip-agent`, its own repository). VID does the thinking (what the disc is, the names,
which languages to keep, the queue) and has all the UI, the agent does the disc and file work. The result is the
same playable MP4 the converter in `movies.md` makes, in the folders of `movies.md`.

The agent is made for this VID and is not a general ripping tool. It has no window of its own beyond a console.

## What the user does

1. Install the agent on the computer with the drive (see Installing), start it, and accept it on the **Disc ripping**
   page of VID (see Linking).
2. Put in a disc and press **Scan**. The scan takes a minute on a DVD and longer on a Blu-ray, and shows its progress.
3. VID tries to tell which film or series it is (see Identifying). Pick the right entry, or type a title or a TMDB
   address in the search box.
4. For a series, pick the season. The titles that look like episodes get consecutive episode numbers; change a
   title's episode or untick it in the plan. A film has its main title ticked.
5. Choose the languages (see Languages), tick **Kids' film** for a children's film, and press **Confirm** (a film is
   confirmed at once) and then **Rip**.
6. Take the disc out when the rip is done; the next disc can be scanned while the agent still converts the last.
   The **jobs list** under the agents shows each title: ripping, converting, sending to VID, done.

Every step but the first can be taken back with the **Change** link; the page shows one step at a time. It is meant to
work on a phone too, but the agent and its drive are on the computer.

## Linking and the agents

An agent is a computer. Several can be linked, each has its own drives and its own disc.

- On its first start the agent makes an Ed25519 key in the user profile and registers the public key with VID. It
  prints a fingerprint, and the Disc ripping page shows the same one on a **pending** card. Any logged in user compares the two
  and presses **Accept**. Nothing is trusted before that. **Reject** or **Revoke** is final for that key.
- Accepted agents keep a WebSocket to VID. The connection starts with VID's challenge, which the agent signs with its
  key, so a copied address is of no use. VID then hands the agent a token (an hour long, renewed on the open
  connection) that the agent sends on its HTTP calls. Revoking makes the token useless at once and closes the connection.
- To link a computer again after it was revoked, run `disc-rip-agent.exe --reset`. It deletes the key and exits,
  and the next start registers as a new agent. A revoked card can be removed with its **Remove** button.
- An agent that is not accepted is forgotten after 24 hours without a sign of life, and at most 5 can wait. The agent
  asks every few seconds, so a waiting one stays.

The agent talks only to the VID address that is built into it. Its routes are `/agent-api` and `/agent-ws`, not the
`/api` and `/ws-api` of the browser. The agent routes **must not** be reachable from the internet: the reverse proxy in
front of VID forwards `/vid/api/` and `/vid/ws-api` and nothing else, and the agent connects to the BFF directly on the
local network, over plain HTTP like Chromecast streaming does. A computer outside the network cannot use the agent
routes, and does not need to.

## Installing

The **Download installer** button on the Disc ripping page serves `setup-vid-disc-agent.exe`, a small program that
holds the agent. It needs no administrator and no autostart:

- It copies the agent to `%LocalAppData%\disc-rip-agent` and makes a Start Menu shortcut, **VID disc agent**.
- It registers the address `vid-disc-agent://` for the current user (`HKCU\Software\Classes\vid-disc-agent`), which
  the **Start agent** button on the Disc ripping page uses. The browser asks once whether to open the agent. The
  button works only in a browser on the same Windows computer, and the page cannot tell if it did anything; the card
  turns Online when the agent has linked.
- It does not start the agent, and the agent does not start with Windows. Start it from the shortcut or the button when
  there are discs. A second start (a double click, the button while it runs) quits quietly: only one agent runs at a time.
  The address carries no commands: the agent ignores whatever follows it, because any web page can open it.

On the first start the agent fetches what it needs into its data folder (`%AppData%\disc-rip-agent`), each from a
pinned address and with a checksum, and does nothing with a file that does not match:

| Tool | For | Where from |
|---|---|---|
| FFmpeg | probing and converting | a pinned release build of FFmpeg for Windows (about 90 MB) |
| MakeMKV | scanning and ripping | makemkv.com, the newest version on its download page, its checksum file checked |
| Tesseract and language data | reading picture subtitles | the Tesseract Windows installer and the `tessdata_fast` files for English, Swedish and Finnish (about 42 MB) |

The installers of MakeMKV and Tesseract are run silently as the user, with no administrator, into a folder of the
agent's own. An installation of MakeMKV or FFmpeg that is already on the computer (the program folders, the path, or the
folder an environment variable names) is used instead and not touched.

**MakeMKV needs a key.** The beta key is on the MakeMKV forum and changes every 30 to 60 days; a bought key does not
expire. Set it once in VID as `MAKEMKV_KEY` (see Configuration): VID sends it to every accepted agent when the agent
connects, and the agent writes it into MakeMKV's own setting (the Windows registry, `HKCU\Software\MakeMKV`, value
`app_Key`) when it differs. When the beta key changes, change the variable and restart VID; the agents follow when they
reconnect. Without `MAKEMKV_KEY` the agents keep the key they have, entered by hand in MakeMKV. When MakeMKV refuses to
work for want of a valid key, the scan or rip fails with "MakeMKV has no valid key: set a new MAKEMKV_KEY in VID".
Uninstalling the agent leaves the key alone: it is the user's MakeMKV setting. The agent installs the newest MakeMKV once, on the first start, and
never updates it. The free beta stops working about 60 days after its release, and a new disc may need a newer
version. To get one, close the agent, delete the `makemkv` folder in its data folder, and start it again: it installs the
newest version. MakeMKV is not part of the installer: its terms of redistribution have not been checked, so the agent
downloads it from makemkv.com.

### Instances: more than one VID on one computer

The names above (folder, address, Start Menu shortcut, single-agent guard, data folder) belong to a build **instance**.
A build without an instance uses the plain names. A build made with `INSTANCE=<name>` adds `-<name>` to all of them
(`%LocalAppData%\disc-rip-agent-<name>`, `vid-disc-agent-<name>://`, **VID disc agent (<name>)**), so agents built for
different VIDs, for example a development and a production one, can be installed side by side, each with its own key,
tools and link to its own VID. Each runs on its own and uninstalling one leaves the other.

- Set `VID_AGENT_INSTANCE` on the BFF to the instance of the build it serves, so that **Start agent** opens the right address.
- Two things are still shared: the MakeMKV key is stored per Windows user (`HKCU\Software\MakeMKV`), so when two VIDs
  push different keys the agent that linked last wins, and a physical drive can be used by one agent at a time.

### Updates

The agent updates itself from VID. VID serves the current build from the folder `VID_AGENT_BUILD_DIR` (see Configuration)
and the agent asks every 30 minutes. When the version differs it waits until it is idle (no scan, rip, conversion or
upload), downloads the file (size and SHA-256 checked), swaps it for its own exe and starts the new one. The agent
card shows the version, an **Update now** button when a newer version exists, and the state of the last check
(up to date, waiting for work to end, downloading, failed). Update now only skips the timer: it never interrupts work.

### The buttons on an agent card

- **Stop agent** (any logged in user) shuts the agent down like Ctrl+C. It is **not** Revoke: the key and the link stay,
  and **Start agent** or the shortcut starts it again. A dialog warns when it has work: finished titles stay on its
  disk, a title that was being ripped is started again.
- **Update now**, see above.
- **Eject** is always possible. **Close tray** is offered when the drive shows no disc and closes the tray when it
  is open; it does nothing when it is closed already. Some slim drives cannot close their tray by themselves.
  VID ejects the disc by itself when a rip ends successfully (the drive section then says to insert the next
  disc). A failed or stopped rip keeps the disc in the drive for a retry.
- **Clear left-over files** (see Files on the agent).

### Uninstalling

`disc-rip-agent.exe --uninstall` removes the program, the Start Menu shortcut and the `vid-disc-agent` address and keeps
the data folder (the key, FFmpeg, MakeMKV, Tesseract) and the rips, which may hold titles that are not converted yet.
`--uninstall --remove-data` also removes those, after running the uninstallers of MakeMKV and Tesseract, and says that
the agent should be revoked in VID. The agent that is running refuses to be uninstalled: close it first. Every start
prints the command in the console banner. An old Startup-folder shortcut of an early version is removed as well.
By hand, the address is removed with `reg delete HKCU\Software\Classes\vid-disc-agent /f`.

## Identifying the disc

After a scan VID sorts the titles of the disc (`classify-titles.ts`) into the main film, episodes, extras, a
play-all title (as long as a run of other titles together) and duplicates (the same duration and chapters). A disc
is a film when its longest title is an hour or more and clearly longer than the next, and a series when it has two or
more titles of about the same length.

VID then searches TMDB for both films and series, with the Blu-ray's own title, the name MakeMKV found and the volume
label (`MY_SHOW_SEASON_1` gives the series and the season, `SHOW_S3_D2` the season and disc). The label's guess only
orders the results. A film candidate is marked when its runtime matches the title: within 3 minutes or 3 %, or, for a
PAL disc that runs 4 % faster, 4 % shorter. An entry is **Sure** when the name matches exactly and there is just one
fit, and it is taken without asking. Otherwise the user picks, or types a title or a TMDB address; **Automatic** goes
back to the guess. Without `VID_TMDB_TOKEN` nothing is identified (see `movies.md`).

## The plan

The plan names, for each title of the disc, whether it is ripped, and for a series which episode it is. The episodes
of one series and season are spoken for VID-wide: a plan starts at the lowest episode that is neither in the library nor
taken by another disc or job, so two computers ripping two discs of a season do not both start at episode 1. A
warning shows when an episode is already taken, when a title's runtime does not match the episode (PAL speed is
allowed for), or when a title is not one of the episodes. A title the same disc has in a job already is marked
and unticked, and keeps its episode.

A film can have more than one title ticked: they become **editions** (a theatrical and a special edition on one
disc). Once two or more are ticked, each one needs an **Edition**, picked from the list (Theatrical, Special Edition,
Extended Edition, Director's Cut, Unrated, Remastered) or typed freely, in any order. **Theatrical** is the normal
edition, filed without a label (`Title (Year).mp4`); the others are `Title (Year) - Label.mp4`. None has to be
Theatrical. The plan warns when an edition is missing or two titles have the same one. A film with one title ticked has no edition, as before.
A title is filed as `Title (Year) - Label.mp4` (see `movies.md`).

Disc 2 of a season usually has the same volume label as disc 1, so VID tells discs apart by a **signature** of the
titles (index, duration, size, chapters, source file) instead.

A claim on an episode lasts as long as its job does: until the file is in the library, or the user discards the item
or the job. A failed item keeps its claim until it is retried or discarded.

### Languages

The languages are chosen for the whole disc, until a title starts to convert.

- **Audio.** Wanted are the film's original language (from TMDB, always on and the default track), English and
  Swedish. Of each wanted language **one** track is kept, the one with the most channels (the first when equal), which
  also drops commentary and a stereo copy of a surround track. A track without a language tag is kept as one group.
  The plan shows the track each title would keep. The same selection is made again from
  FFmpeg's own probe when converting, and a difference is logged. MakeMKV rips all tracks; the choice is made when converting.
- **Subtitles.** Chips for English, Swedish and Finnish and for every language on the disc; each says whether it is on
  the disc as text, as pictures, or not on the disc. Of those on the disc, English, Swedish and Finnish are ticked.
- **Kids' film** puts a film in `KidsMovies` instead of `Movies`. It is not asked for a series.

## The rip, converting and filing

A confirmed plan becomes a **job** with an item for each title, saved in `rip-jobs.json` in `VID_DATA_DIR`
(so a restart of VID loses nothing). Each item's final path is chosen when the job is made, by the rules of
`movies.md` (`Movies|KidsMovies/Title (Year)/Title (Year).mp4`, `TvSeries/Series/Season NN/Series - SxxEyy - Title.mp4`),
and never changes, because the library item's id is made from it. VID never overwrites a file in the library: the plan warns
when the film or episode is in the library already, and if the path (or one of the subtitle files) exists when the item is filed,
the item **fails** with "The library has this file already", and the converted file is kept by VID.
The user then either discards the item (the library is left as it is), or presses **Replace**: the old MP4 and its subtitle
files are moved to a `_trash` folder inside the category's folder (not scanned, files there are removed after 30 days), and
the kept file is checked and put at the same path, so the library item keeps its TMDB match and its audio and subtitle
choice. Replace is on the item in the jobs list, for any logged-in user; the plan page only warns. The item also has **Add as edition** (a film only): it asks for a
label and files the new file as `Title (Year) - Label.mp4`, leaving the old file in place. It is refused when that
label is used already. (Deleting the old files by hand and pressing **Retry** also works.) After a restart of VID the kept file is gone: Replace, Retry and **Convert again**
make the MP4 again from the MKV, which the agent reports back when it connects.

1. **Ripping.** The agent runs MakeMKV once for each selected title into its temp folder (`DISC_RIP_TEMP`, else
   `%LocalAppData%\disc-rip-agent\rips`), one title at a time. Opening the disc before each title takes a while
   and shows as an unspecific progress bar; the page shows the speed and the time left. It needs the free space the
   scan reports plus 1 GB. **Stop** stops ripping only: titles that are saved stay and go on to convert, the one
   that was being ripped is dropped, and **Retry** rips just the missing titles (the same disc must be in the drive).
2. **Converting.** As soon as a title is saved, the agent probes it and VID answers with the ffmpeg job (the plan
   made by `convert-plan.ts`: the same rules as `movies.md`, Converting, plus the audio selection above and no
   chapters). The agent runs only its own FFmpeg with the arguments for fixed `{input}` and `{output}` places, no shell,
   so that a wrong address on the network cannot order it to run anything else. Video that is H.264 is kept;
   the rest is encoded to H.264 (a 60 fps cap and a tone-map from HDR to SDR are part of the plan). Software encoding
   of a DVD title takes about 3 to 4 minutes on a desktop CPU. The conversion of a title can overlap the ripping of the
   next, and one title is converted at a time on an agent.
3. **Picture subtitles.** DVD subtitles (VobSub) and Blu-ray subtitles (PGS) are pictures. The agent reads them out of the MKV, decodes the pictures,
   prepares them (cut to the text, inverted, three times larger, a white border) and reads them with Tesseract, 4 at a time,
   for each wanted language it has data for. English gets a few safe fixes for the I and l that OCR confuses (lf, lt,
   `lvanova`); Swedish is left as read. The result is a `<name>.<language>.vtt` next to the MP4. It takes about 20 seconds
   a language for an episode. In an episode about 1.5 % of the words are wrong, nearly all names, so a subtitle is
   good to watch with and not perfect. A Blu-ray track takes about 45 seconds a language. Any language Tesseract has no data for is not
   converted.
4. **Sending.** The agent sends the subtitle files and then the MP4 to VID in 8 MB chunks that can be resumed, with a
   SHA-256 of the file. VID checks the hash while it receives the bytes and after the last one (a mismatch removes the
   upload and the agent starts it again), and takes up to 100 GiB (`RIP_UPLOAD_MAX_BYTES`) when the media drive has the room.
   Parts are kept in `<VID_MEDIA_ROOT>/_rip-incoming`, which the scanners ignore, so filing is a rename.
5. **Verifying and filing.** VID probes the MP4 (the duration within 5 s or 2 %, and the number of audio tracks as
   planned), moves it with its subtitles into the final path, scans the library and sets the TMDB match. The
   item is **done**; VID tells the agent, which deletes its MKV and MP4. Only the converted file is kept: the disc is needed
   again to redo a title.

Ripped files stay on the agent that ripped them. They are not converted by another computer, and the MKV is never
sent. A job and its items belong to that agent and drive.

### The jobs list

Each item has a state: ripping, ripped (waiting to convert), converting (with the step it is on, `Step x of y`, the
language being read, or Sending to VID), verifying, filing, done, failed, stopped or canceled. Items of an agent that is offline show **Waiting for the
agent**. Per item:

- **Stop** (while converting, not while sending) stops the conversion and parks the item as **Stopped**, which keeps its episode.
- **Convert again** (failed, stopped, or waiting at 100 %) removes the MP4 and starts again from the MKV that the
  agent kept.
- **Retry** (failed or canceled) rips the missing titles again.
- **Discard** removes the item and its files and frees its episode. It asks first when the MKV would be lost.

A job whose items are all done or canceled is forgotten after 7 days.

### Files on the agent

The agent keeps a `manifest.json` in its temp folder: each title with its state, its MKV, and the probe. Nothing is
deleted when the agent restarts or the connection drops, apart from what is half done (a title that was being ripped is
failed and its folder removed, a conversion goes back to the MKV). The agent tells VID the list when it connects and when
it changes, together with the space used and free in the temp folder, and VID takes the list as the truth about the files.
Rips and conversions go on while the link is down.

The agent card shows `Temp space: X used · Y free`. Files for which VID has no item any more (for example an item that was
discarded while the agent was offline) are shown as **left over**; **Clear left-over files** removes only those. Failed
items are never removed by it, since they hold the episode and may be the only copy; they have their own buttons.

## Configuration (BFF environment)

The variables of `library.md` and `movies.md` apply. In addition:

| Variable | Required | Meaning |
|---|---|---|
| `VID_DATA_DIR` | for real use | `agents.json` (the agents and their keys) and `rip-jobs.json`. Without it they are in memory and every agent must be accepted again after a restart. |
| `VID_MEDIA_ROOT` | yes | Also holds `_rip-incoming`. |
| `MAKEMKV_KEY` | no | The MakeMKV registration key, sent to each accepted agent when it connects (see Installing). Not logged. Read at start: restart VID after changing it. |
| `VID_AGENT_INSTANCE` | no | The `INSTANCE` the agent served from `VID_AGENT_BUILD_DIR` is built with. The Start agent button opens the address that build registers: `vid-disc-agent-<instance>://start`, or `vid-disc-agent://start` without it. |
| `VID_AGENT_BUILD_DIR` | no | A folder with `disc-rip-agent.exe`, `disc-rip-agent.version` (one line) and `setup-vid-disc-agent.exe`. Without it agents are not updated and the installer button gives an error. |

The build is made in the agent repository with `make windows VID=http://<vid host>:3051 [INSTANCE=...]`, which bakes the address in and writes the three files to `build/<instance>` (`build/default` without an instance); point `VID_AGENT_BUILD_DIR` at that folder.
`VERSION` is the version the agents compare; a build without one gets the time, so each build is an update. For a release,
`make source-version VID=...` prints a version that changes only when the agent program does.

The agent has a few environment variables of its own, for odd computers: `DISC_RIP_VID` (the VID address when none is
baked in), `DISC_RIP_TEMP` (the rip folder), `DISC_RIP_FFMPEG`, `DISC_RIP_MAKEMKV` and `DISC_RIP_TESSERACT` (a folder
with a copy of each) and `DISC_RIP_NO_UPDATE=1` (no self-update).

## Limits and things to know

- A dirty or damaged disc rips slowly and may fail: MakeMKV's read errors show in the failure text. Clean it first.
  There is no way to skip read errors.
- DVD and Blu-ray discs only. MakeMKV beta needs a current key (see Installing); UHD discs and their HDR have not been tried.
- A PAL DVD runs about 4 % faster than the film: the runtime check allows for it, the file is not slowed.
- Some TVs and Chromecasts cannot decode multichannel AAC; surround is made as Dolby (see `movies.md`, Surround audio).
- The agent has no uninstaller entry in Windows' Apps list: use `--uninstall`.

## API

Browser side, with the login cookie, over the same WebSocket as the rest of VID (`/ws-api`) and `/api`:

| Action or route | Purpose |
|---|---|
| `agents_subscribe` | Push of the agents (`agents_state`): cards, drives, discs, plans, rips, jobs, space |
| `agent_accept`, `agent_revoke`, `agent_remove` | Link, revoke, remove a revoked row (any logged in user) |
| `agent_eject`, `agent_close_tray`, `agent_stop`, `agent_update`, `agent_clear_temp` | The agent card buttons |
| `disc_scan`, `disc_identify`, `disc_choose`, `disc_plan`, `disc_confirm` | The steps of one disc |
| `disc_rip`, `disc_rip_cancel` | Start and stop ripping |
| `rip_job_retry`, `rip_item_discard`, `rip_item_add_edition`, `rip_item_reconvert`, `rip_item_stop_convert` | The jobs list |
| `GET /agent-installer` | The installer download (login needed) |

Agent side, under `/agent-api` and `/agent-ws` (see the agent repository's README for the messages): `POST /register`,
`GET /me`, `GET /update`, `GET /update/file`, `POST /uploads`, `PUT /uploads/:id?offset=N`, and the WebSocket.
