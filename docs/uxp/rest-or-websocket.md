# REST or WebSocket

A remote app's BFF can offer the same thing over REST (`@Route`) or over WebSocket (`@WebSocketAction`).
This page is the rule of thumb for choosing, so every app does not decide it again.

---

## The rule

| Use REST when | Use WebSocket when |
|---|---|
| The browser asks and needs the answer or the error back for that call: lists, details, start, save, delete. | The server pushes something nobody asked for: progress, live state, "something changed". |
| It must be a plain URL: images, downloads, uploads, anything an `<img>` or a Chromecast fetches. | The same message goes to many clients at once. |
| A script, curl or another service has to call it. | The calls are small and frequent, and no result is needed: seek, volume, play/pause on a live player. |

Most apps end up with this hybrid:

1. The UI **subscribes** over WebSocket and receives the state.
2. The UI **changes** things over REST.
3. The server updates its state and pushes it. The UI follows the push, not the REST response.

Errors do not decide it: a WebSocket action answers with the same error JSON (code and details) as a REST route.
What differs is the client side. REST goes through RTK Query, which gives caching, loading flags and error handling
for free. A WebSocket action is plain request and response that the app handles itself.

---

## Examples

| App | Subscribe and state | Commands |
|---|---|---|
| `vid` casting | WebSocket (`cast_subscribe`, `chromecasts_subscribe`) | REST (`/chromecasts/:deviceId/play` and so on) |
| `pic` casting | WebSocket (`cast_subscribe`, `cast_state`) | REST (`/cast/slideshows/:deviceId/play` and so on); the image the Chromecast fetches is a signed REST URL |
| `aud` player | WebSocket (`player_subscribe`) | WebSocket (`player_play_tracks`, `player_pause` and so on) |

Both ways work. When an app already uses one style for a feature, keep to it. Moving commands from one
transport to the other gains nothing by itself.
