# PIC Slideshow and Casting

A slideshow plays a list of photos one after the other, in the browser or on a Chromecast.

## Browser slideshow

It is started from the **Slideshow** entry in the ⋯ menu of a grid (an album, tag, search, favorites), from the
selection bar (the selected photos), the ⋯ menu of a tile on the Albums and Tags pages (all the photos of that album or tag), from the viewer (**Slideshow from here**: the rest of that day, then it loops to the
day's first photo) and from the small play icon after a day's date on the timeline.

- It fills the window, and asks the browser for real full screen (like F11) when it starts from a click; it leaves full screen when it closes. It plays the previews (up to 3840 px). The next two photos load in the background and the timer starts
  when the photo on screen has loaded. The screen is kept on while it plays, where the browser allows it.
- Buttons and keys: previous (←), next (→), play and pause (Space), start again from the first photo (Home), 3, 5 or 10 seconds per photo (1, 2, 3), effect
  (E: fade, slide, Ken Burns, none), shuffle (S), repeat (R), caption and date over the photo (C), browser full screen on and off (F), Esc closes. Reduced
  motion in the device settings turns the effects off.
- The choices are kept in the browser (`pic.slideshow`).

## Casting

The slideshow's cast button lists the Chromecasts found on the network. Choosing one starts the show on it; the browser
page then follows the device and its buttons control the device.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#8b949e', 'signalTextColor': '#8b949e', 'actorLineColor': '#8b949e', 'loopTextColor': '#8b949e', 'labelBoxBorderColor': '#8b949e'}}}%%
sequenceDiagram
    participant UI as Browser
    participant BFF as pic-bff
    participant CC as Chromecast
    UI->>BFF: POST /cast/slideshows (devices, photo ids in play order, start, interval, repeat)
    BFF->>CC: launch Default Media Receiver, LOAD signed preview link
    CC->>BFF: GET /cast/image/:id?exp&sig
    BFF-->>UI: cast_state (WebSocket)
    loop every interval
        BFF->>CC: LOAD next photo
        BFF-->>UI: cast_state
    end
```

- The **BFF holds the show** and runs its timer, one show per device. The browser can be closed or reloaded and the
  show goes on. Several devices can be started in one request (the page picks one).
- The device fetches each photo itself, from a signed link without a cookie: `GET /api/cast/image/:id?exp=&sig=` serves
  the preview as WebP, with the turn applied. The signature is made for that one photo and lasts 12 hours. The address
  is built from `PIC_PUBLIC_BASE_URL`, which must be reachable from the Chromecast (the BFF port on the LAN; the
  firewall must let the device connect to it). Without it casting is off and the cast menu says so.
- A photo the device cannot show is skipped; three in a row end the show with an error.
- Starting a show on a device that already has one replaces it without stopping the receiver app. Stopping a show stops
  the app, which returns the TV to its backdrop. A show that another sender takes over (VID, a phone) ends.
- Captions are not shown on the TV: the receiver shows only the picture.

### The cast bar

While any show runs, every PIC page has a bar at the bottom with the current photo, the device, the position, previous,
play or pause, next and stop. The other bars at the bottom (selection, undo, timeline scrubber) move up to leave room.
A reload brings the bar back, as the state is pushed over the WebSocket (`cast_subscribe`, `cast_state`).

The slideshow button in the bar opens the show in the browser: the page gets the photos in the show's play order
(`GET /api/cast/slideshows/:deviceId/photos`), starts at the show's photo, and takes over its interval and repeat.
Changing the interval or repeat there is sent to the device (`PUT .../settings`). Shuffle is chosen when the show starts.
Closing the slideshow page leaves the show running.

### Routes

| Route | Purpose |
|---|---|
| `GET /api/cast/devices` | the Chromecasts found, and whether casting is set up |
| `GET /api/cast/slideshows` | the shows running |
| `POST /api/cast/slideshows` | start (device ids, photo ids, start, interval, repeat) |
| `PUT /api/cast/slideshows/:deviceId/settings` | interval and repeat |
| `POST /api/cast/slideshows/:deviceId/play`, `pause`, `next`, `previous`, `restart`, `stop` | control |
| `GET /api/cast/slideshows/:deviceId/photos` | the photos of the show, in play order |
| `GET /api/cast/image/:id?exp&sig` | the signed preview, no login |

### Implementation

The discovery (mDNS) and the connection to a device (`CastDiscovery`, `CastSender`) are in the shared BFF package, as they
are not specific to photos. A `CastSender` launches the receiver, loads one item after the other, answers the device's
heartbeat, and reports when the connection is lost or another app takes the device. In `pic-bff`, `CastSlideshow`
(`cast-slideshow.ts`) is one show on one device with its timer, and the slideshow service (`cast-slideshow.service.ts`)
holds the shows.
