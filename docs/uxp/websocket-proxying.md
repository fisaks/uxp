# WebSocket Proxying

How WebSocket traffic flows between the **browser**, **UXP** and a **remote app**, and how the connections are kept healthy (auth, queueing, ping/pong, reconnect, logout cleanup).

A remote app never exposes its WebSocket directly to the browser. The browser connects to UXP, and UXP proxies the frames to the app.

---

## Overview

Each tab has one socket for the UXP shell and one socket per remote app in use, however many placements of the app (page, System Center panel, health) are mounted.

```mermaid
flowchart LR
    subgraph tab["Browser tab"]
        shell["UXP shell<br/>UxpBrowserWebSocketManager"]
        appA["App A bundle<br/>BrowserWebSocketManager"]
        appB["App B bundle<br/>BrowserWebSocketManager"]
    end
    subgraph bff["uxp-bff"]
        localWs["/ws-api<br/>health, shell actions"]
        proxyWs["/ws-api/:appid<br/>proxy"]
    end
    bffA["App A bff<br/>/ws-api"]
    bffB["App B bff<br/>/ws-api"]

    shell --- localWs
    appA --- proxyWs
    appB --- proxyWs
    proxyWs --- bffA
    proxyWs --- bffB
```

The proxy opens one upstream socket per browser socket and forwards frames in both directions. It does not parse them.

---

## Browser side

`BrowserWebSocketManager` (one per app, in `uxp-ui-lib`) owns the socket of an app. Every `WebSocketProvider` makes its own `BrowserWebSocketClient` from the manager, so multiple mounted placements of the app (bundle) share the socket but keep their own listeners.

```mermaid
flowchart TB
    subgraph Page["Placement: page"]
        PP["WebSocketProvider"] --> PC["Client<br/>own listeners, own Redux store"]
    end
    subgraph Drawer["Placement: system drawer"]
        DP["WebSocketProvider"] --> DC["Client<br/>own listeners, own Redux store"]
    end
    PC --> Conn
    DC --> Conn
    subgraph Mgr["BrowserWebSocketManager (one per app in tab)"]
        Conn["WebSocketConnection<br/>subscription table, pending requests, reconnect"]
    end
    Conn <-->|one socket| Proxy["uxp-bff /ws-api/:appid"]
```

- **Pushes** are delivered to every client that listens for the action. Each placement has its own store, so each needs the data.
- **Requests** (`sendMessageAsync`) are answered by id on the connection.
- **Code outside React** (for example Redux thunks) sends through `manager.sendMessage`.
- **The socket** opens when the first client attaches, and closes shortly after the last one detaches.

### Subscriptions

Subscribe with the `subscriptions` prop of `WebSocketProvider` or with `useWebSocketSubscription`. A subscription is identified by action plus payload.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#8b949e', 'signalTextColor': '#8b949e', 'actorLineColor': '#8b949e', 'loopTextColor': '#8b949e', 'labelBoxBorderColor': '#8b949e'}}}%%
sequenceDiagram
    participant A as Client A (page)
    participant B as Client B (drawer)
    participant C as WebSocketConnection
    participant S as App bff

    A->>C: subscribe(x:subscribe, payload)
    C->>S: x:subscribe (count 1)
    S-->>A: snapshot
    B->>C: subscribe(x:subscribe, same payload)
    C->>S: x:subscribe again (count 2)
    S-->>B: snapshot
    Note over C,S: every subscribe is sent, so each placement gets its own snapshot
    A->>C: unsubscribe
    Note over C: count 1, nothing sent
    B->>C: unsubscribe
    C->>S: x:unsubscribe (count 0)
```

- `x:subscribe` gets `x:unsubscribe` at count 0. Other actions are not unsubscribed unless `unsubscribeAction` is given.
- All active subscriptions are sent again after every reconnect of the browser socket and after the remote app comes back (`remote_up`), because the app forgets them with its socket.
- Server side, subscriptions belong to the socket, not to the user.

---

## Connection setup in UXP

For `GET /ws-api/:appid` the proxy:

1. Starts listening to the browser socket right away and queues frames that arrive before the upstream is ready (see below).
2. Looks up the app (`AppEntity`). Unknown app: error message and close.
3. Verifies the access token cookie when present. Without a user and without `app.config.wsPublic` it sends `UNAUTHORIZED` and closes.
4. Connects upstream, up to 3 attempts. The upstream URL is `baseUrl + contextPath + (wsPath ?? "/ws-api")`. It forwards `cookie`, `user-agent` and `x-forwarded-for` (real IP appended).
5. If the browser left meanwhile, closes the new upstream socket and stops.
6. Registers the socket under `user.sessionId` (logout cleanup) and starts forwarding. Queued frames are sent first, in order.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#8b949e', 'signalTextColor': '#8b949e', 'actorLineColor': '#8b949e', 'loopTextColor': '#8b949e', 'labelBoxBorderColor': '#8b949e'}}}%%
sequenceDiagram
    participant B as Browser
    participant P as uxp-bff proxy
    participant A as App bff

    B->>P: WS upgrade
    B->>P: first frames (subscribe)
    Note over P: frames queued
    P->>P: app lookup, jwtVerify
    P->>A: connect (cookie forwarded)
    A-->>P: open
    P->>A: queued frames, in order
    A-->>P: snapshot
    P-->>B: snapshot
    Note over B,A: from here frames are forwarded as they arrive
```

### Frame queue

While the upstream is not connected (setup and upstream reconnect) browser frames wait in a queue of at most 1000 frames or 1 MB. When the limit is exceeded the browser socket is closed with `1013`, and the browser reconnects.

### The app side

`registerLocalWebSocketHandlers` (in `uxp-bff-common`) attaches its `message` handler as soon as the connection is accepted. Each message waits for the token verification to finish, so frames sent right after open are handled in order. Then it stores `{ socket, user, requestMeta }` in the `ServerWebSocketManager` and dispatches by `action`. Each action declares whether it needs authentication, which roles, and an optional payload validation. The proxy may let a connection through, but the app still enforces action-level security.

---

## Upstream drop and recovery

When only the upstream socket drops, the browser socket stays open.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#8b949e', 'signalTextColor': '#8b949e', 'actorLineColor': '#8b949e', 'loopTextColor': '#8b949e', 'labelBoxBorderColor': '#8b949e'}}}%%
sequenceDiagram
    participant B as Browser
    participant P as uxp-bff proxy
    participant A as App bff

    A--xP: upstream closed
    P-->>B: uxp/remote_connection DISCONNECTED
    Note over B: UI shows "remote recovering", frames queue in the proxy
    loop up to 5 attempts, increasing delay
        P->>A: connect
    end
    A-->>P: open
    P-->>B: uxp/remote_connection success
    P->>A: queued frames
    Note over B: remote_up, active subscriptions are sent again
    B->>P: subscribe (replay)
    P->>A: subscribe
    A-->>B: snapshots
```

If all attempts fail, the proxy closes the browser socket and the browser reconnects with backoff.

### Expired access token

The upstream reconnect reuses the cookie of the original upgrade, and the access token has a limited lifetime. Before each attempt the proxy checks the token. If it has expired, it closes the browser socket with code `4001` instead of reconnecting upstream.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#8b949e', 'signalTextColor': '#8b949e', 'actorLineColor': '#8b949e', 'loopTextColor': '#8b949e', 'labelBoxBorderColor': '#8b949e'}}}%%
sequenceDiagram
    participant B as Browser
    participant P as uxp-bff proxy
    participant A as App bff

    A--xP: upstream closed
    Note over P: access token expired
    P-->>B: close 4001
    B->>B: POST /api/refresh-token
    B->>P: new WS upgrade (fresh cookie)
    P->>A: connect
    Note over B: subscriptions are sent again
```

The browser reconnects on any close code other than `1000`: it waits with exponential backoff (limited number of attempts) and refreshes the token before each attempt. A refresh the server rejects (`401`) ends the reconnecting.

---

## Keepalive

The proxy pings **both** sockets at a fixed interval and closes a socket that does not answer in time.

The app's own handler pings at a longer interval, but stops as soon as it receives a ping from the other side. Behind UXP the proxy drives liveness. Run standalone, the app keeps pinging, with no special case in the code.

---

## Message formats

Both ends handle two frame types, and the proxy forwards both unchanged:

- **Text:** JSON `{ action, id?, payload }`.
- **Binary:** `MAGIC_BINARY_PREFIX`, header length, JSON header (action, id, payload), then the binary payload.

---

## Logout cleanup

The proxy keeps browser sockets per session in `activeSessions: Map<sessionId, Set<WebSocket>>`. On logout `closeAllActiveWebSockets(sessionId)` closes them all.

---

## Setup checklist

1. UXP has the app configured: `AppEntity.baseUrl`, `config.contextPath`, optional `config.wsPath` (default `/ws-api`), optional `config.wsPublic` (allow guests).
2. The app exposes a WebSocket (usually `/ws-api` under its context path) and accepts the token cookie.
3. The app's browser code uses the `data-ws-path` that UXP rewrites to `/ws-api/:appIdentifier`.

---

## Design notes

- The proxy is dumb: it forwards frames and never interprets actions.
- Resilience is layered: UXP recovers the upstream socket, the browser recovers its own socket.
- Security is layered: UXP gates guests, the app enforces per-action auth and roles.

---

## Code

- Proxy: `packages/uxp-bff/src/websocket/registerRemoteWebSocketHandler.ts`
- App side: `packages/uxp-bff-common/src/websocket/registerLocalWebSocketHandlers.ts`
- Browser: `packages/uxp-ui-lib/src/features/websocket/` (`BrowserWebSocketManager`, `BrowserWebSocketClient`, `WebSocketConnection`, `WebSocketProvider`, `useWebSocketSubscription`)
- UXP shell socket: `packages/uxp-ui/src/app/UxpBrowserWebSocketManager.ts`
