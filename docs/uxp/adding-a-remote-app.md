# Adding a Remote App

A practical checklist for adding a new remote app (UI + BFF) to the monorepo and running it
in development. It was written while adding `aud` (audio) and uses `demo-*` as the template.
The newer apps (`aud`, `vid`, `pic`) show what a real app grows into: WebSocket state, a System
Center panel, a health page, a My Settings entry and, for `pic`, a MySQL database. Look at them
when the demo has no example for what you need.

For the concepts behind each step see [Remote app contract](./remote-app-contract.md),
[Remote app runtime](./remote-app-runtime.md) and [Platform config](./platform-config.md).
For production see [Deployment guide](./deployment-guide.md#adding-a-new-remote-app).

Below, `xyz` stands for your app's identifier.

---

## 1. Choose names, ports and route

| Item | Convention | Example (`aud`) |
|---|---|---|
| Identifier | short, lowercase, used as `contextPath` | `aud` |
| Packages | `xyz-ui`, `xyz-bff`, optional `xyz-common` | `aud-ui`, `aud-bff` |
| npm names | `@xyz/ui`, `@xyz/bff`, `@xyz/common` | `@aud/ui`, `@aud/bff` |
| UI dev port | next free `30N0` | `3040` |
| BFF port | UI port + 1 | `3041` |
| UXP route | what the user sees in the URL | `/audio/*` |

Ports in use:

| App | UI | BFF |
|---|---|---|
| uxp | 3000 | 3001 |
| h2c | 3010 | 3011 |
| demo | 3020 | 3021 |
| uhn | 3030 | 3031 (master) |
| aud | 3040 | 3041 |
| vid | 3050 | 3051 |
| pic | 3060 | 3061 |

---

## 2. Create the packages

Copy from `demo-bff` / `demo-ui` and delete what the app does not need. For an app with a
database look at `h2c-bff` and `pic-bff`, for WebSockets, health and system pages at `aud-*` and `vid-*`. Keep the files below;
the demo's chat, binary and rich-text features are examples, not requirements.

**`xyz-bff`**
- `package.json` (`type: commonjs`, `dev` script is `tsx watch src/xyz.bff.ts`), `tsconfig.json`
  (references `uxp-common` and `uxp-bff-common`), `eslint.config.js`
- `src/env.ts`: loads `.env.dev` / `.env.prod` via `envLoader` and validates required keys
- `src/xyz.bff.ts`: Fastify with cookie + JWT plugins, `HandlerRegistry.discoverHandlers`,
  `registerRoutes`. Controllers live in `src/controllers/` and use `@Route(...)`.
- Routes are served under `/api`. They require login by default (`authenticate: true`).

Only add what the app uses. A BFF without a database should not import `HealthController`
from `uxp-bff-common`: it opens a TypeORM query runner. Add `@fastify/websocket` and
`registerLocalWebSocketHandlers` only when the app has WebSocket actions.

**`xyz-ui`**
- `package.json`, `tsconfig.json` (references `uxp-common`, `uxp-ui-lib`), `eslint.config.js`
- `index.html`: the standalone entry. It has the `window.uxp` stub used outside UXP, the
  `data-uxp-remove` library script tags, and the root element (see below).
- `src/index.tsx`: `initApplication(documentRoot)` calls `mountRemoteApp` from `uxp-ui-lib` with
  the pages, the default page, the store and `styleInsert`; it also calls itself directly when
  `window.__UXP_PORTAL__` is not set (standalone mode). `mountRemoteApp` reads the `data-*`
  attributes of the root element (`getBaseUrl()`, `getAppOption()` etc. from `uxp-ui-lib`), creates
  the Emotion cache and the React root, and wraps the page in `ShadowRootProvider`, so
  `usePortalContainerRef()` works. It returns `{ main, rerender, unmount }`; return `unmount`
  from `initApplication`. Keep `module.hot.accept([...])` in `index.tsx` and call `rerender`
  from it (webpack needs the literal module paths there). See `demo-ui/src/index.tsx`.
- `src/app/store.ts`: Redux store that must include `remoteApp: remoteAppReducer`
- `src/XyzApp.tsx`: `UxpTheme`, `RemoteAppListener`, `BrowserRouter basename={basePath}`,
  `RemoteNavigationListener`

React, ReactDOM, Emotion and Axios are browser globals supplied by the platform. Do not bundle
them (the base webpack config marks them as externals).

Root element in `index.html`:

```html
<div id="root" data-base-route-path="/xyz" data-base-url="/xyz/"></div>
```

Add `data-ws-path="/xyz/ws-api"` when the app uses WebSockets, and `data-app-option='{...}'`
only if the app reads it (`getAppOption`). Unused attributes are just noise.

**`xyz-common`** (optional): shared request/response types and JSON schemas for
WebSocket actions and REST payloads, used by both BFF and UI. Create it when the first
shared type exists. Add `"@xyz/common": ["packages/xyz-common/dist", "packages/xyz-common/src"]`
to `paths` in the root `tsconfig.json`, and add it to the `watch` filter in the root
`package.json`.

After creating the packages run `pnpm install` from the repo root.

**Database (only if the app uses MySQL)**

Copy the data source from `pic-bff/src/db/typeorm.config.ts` (or `h2c-bff`) and call
`connectDatabase` from `uxp-bff-common` before the server listens. Then:
- add `database/script-templates/0N-create-xyz-db.sql` (copy an existing one, placeholders `{{MYSQL_XYZ_DATABASE}}` etc.)
- add `XYZ` to `UXP_DATABASES` and set `MYSQL_XYZ_DATABASE`, `MYSQL_XYZ_USER`, `MYSQL_XYZ_PASSWORD` in `.env.dev`,
  `.env.template` and the production env
- the init scripts only run when the DB container starts, so for a running container create the
  database and grant by hand with `docker exec ... mysql -uroot`
- the BFF's own `env.ts` requires these keys (not `uxp-bff`'s)
- the TypeORM config needs `/* global __filename */` at the top to pass lint

---

## 3. Webpack (UI)

Three small configs, copied from `demo-ui`. Each calls a function in `webpack.app.config.cjs` at the repo root:

- `webpack.config.cjs`: `createAppConfig({ dir, id, name, pages })` gives the entry, output and one `HtmlWebpackPlugin` per page (`publicPath: "/xyz/"`)
- `webpack.devserver.config.cjs`: `createDevServerConfig({ ..., port })` gives the dev server on the UI port (BFF on port + 1), proxies and HMR path
- `webpack.production.config.cjs`: `createProductionConfig({ ..., name })` gives the minified build with content-hashed file names

**The `META_TAG` and `output.library.name` must be identical.** UXP loads the script tagged
`data-uxp-remote-app="<META_TAG>"` and then calls `window[<META_TAG>].initApplication(shadowRoot)`.
If they differ the app never mounts and nothing is logged.

Dev server essentials:
- `webSocketURL: "auto://0.0.0.0:0/ws-xyz"` and `webSocketServer.options.path: "/ws-xyz"`
  (HMR; must be unique per app, see section 4)
- proxy `/xyz/api` to the BFF, rewriting `^/xyz/api` to `/api`
- proxy `/xyz/ws-api` to the BFF with `ws: true` (only when the app has WebSockets)
- proxy `/xyz/` to the dev server itself, rewriting `^/xyz/` to `/`
- serve `public/static/libs` at `/static/libs` (the development React/Emotion/Axios globals)

Optional extras seen in other apps, only needed when used: `health.html` / `system.html`
entries (`healthEntry` / `systemEntry`), a `settings.html` entry for a My Settings view (`settingsEntry`) and an `admin.html` entry for a Control Panel page (`adminEntry`), see [System capabilities](./system_capabilities.md), an AJV alias, a `static/` folder.

A `health.html` page is a faceless page that polls the app's server and calls `getUxpWindow()?.signal.health({appId, items, updatedAt})` with items `{id, severity: ok|warn|error, message}`; a failed request is reported as an error item, since a server cannot report its own death. It needs a `health` entry in the webpack `pages` and a `healthEntry` in the app's UXP config. See [VID system page and health](../vid/system.md) for an example.

---

## 4. Platform wiring

1. **Root `package.json`**: add `start:xyz-app` and `start:xyz-bff` scripts.
2. **`devserver.sh`**: add a tmux window (next free number, after the last `tmux new-window`) that runs the two scripts.
3. **UXP UI dev server** (`packages/uxp-ui/webpack.devserver.config.cjs`): proxy
   `/ws-xyz` to the app's UI port with `ws: true`, so HMR works inside UXP.
4. **`nginx/nginx-dev-https.conf`**: add a `/ws-xyz` location, same as the others.
5. **`.env.template`**: document `REMOTE_HOST_XYZ=http://localhost:30N0`.
   Do **not** add it to the required keys in `uxp-bff/src/config/env.ts`; the dev config
   reads it with a default, and adding a required key breaks existing `.env.*` files.
6. **`CLAUDE.md`**: add the start commands and a row in the packages table.
7. **`packages/uxp-config-dev/src/uxp.dev.config.ts`**: add, using `defineConfig`:
   - `apps`: `{ name, baseUrl: REMOTE_HOST_XYZ, config: { contextPath: "/xyz", mainEntry: "index.html" } }`
   - `pages`: `{ identifier, name }`
   - `pageApps`: connects the page to the app, with `roles`
   - `routes`: `{ identifier, routePattern: "/route/*", link: "/route/", page, accessType: "role-based", roles }`
   - `routeTags`: put the route in `header-menu` to get a menu entry

In dev the UXP BFF applies this config on startup, but it loads the **built** package
(`packages/uxp-config-dev/dist`). `pnpm run watch` rebuilds it; otherwise run
`pnpm --filter @uxp/config-dev build` and restart the BFF, or run
`pnpm --filter @uxp/config-dev apply-config` against a running BFF
(see [Platform config](./platform-config.md#applying-config)).

`REMOTE_HOST_XYZ` is optional in `.env.dev`: the dev config falls back to
`http://localhost:30N0`. Set it only if the app runs on another host.

---

## 5. Production

Covered in [Deployment guide: Adding a New Remote App](./deployment-guide.md#adding-a-new-remote-app):
a BFF container, the UI build output in the web-remote image, nginx location blocks, and the
app registered with `baseUrl` and `contextPath`.

If the app's BFF runs on a different host from web-remote (for example `aud-bff` on a
Raspberry Pi next to the audio hardware), the registered `baseUrl` must point at a host that
serves both the static UI and the `/xyz/api` proxy.

---

## 6. Verify

1. `pnpm install`, then build both packages (`pnpm build` in each) and lint from the root,
   for example `pnpm exec eslint "packages/xyz-*/src/**"`.
2. Start the BFF with the env loaded (`set -a; . ./.env.dev; set +a`) and check an
   unauthenticated request returns 401.
3. Check an authenticated request returns 200. Sign a token with `JWT_SECRET` and send it
   in the `accessToken` cookie.
4. Start the UI dev server and check `index.html` and the bundle are served.
5. Start the whole stack (`./devserver.sh start`), apply the config, log in and open the
   route. Check the app renders inside the Shadow DOM, that API calls go through
   `/api/content/resource/xyz/...`, and that HMR works.

---

## Pitfalls

- `META_TAG` differing from `library.name` leaves the app blank (section 3).
- MUI popovers, menus and dialogs must use the shadow-root portal container, otherwise they
  render outside the Shadow DOM and lose their styles. See `usePortalContainerRef()` in
  `uxp-ui-lib`, which needs the `ShadowRootProvider` above. Pass the container as a function
  (`container: () => portalContainer.current`): the ref is empty on the first render.
- Controllers are discovered by scanning `src/controllers`; a controller must be an exported
  class with `@Route` methods, otherwise it is not registered.
- The HMR path (`/ws-xyz`) must be unique per app or dev servers steal each other's sockets.
- Webpack dev server reads its proxy rules at startup. After adding a proxy (for example
  `/xyz/ws-api`) restart the UI dev server, otherwise the request falls through to the
  catch-all `/xyz/` rule and the WebSocket never reaches the BFF.
- `devserver.sh` sources `.env.dev` as a shell file, so a value with spaces must be quoted
  (`NAME="a b"`), or sourcing fails. dotenv, which the BFFs use, accepts the quotes.
- Live data is subscribed with the `subscriptions` prop of `WebSocketProvider` (or `useWebSocketSubscription`
  in a component). Subscriptions are sent when the connection opens, replayed after every reconnect and after
  the remote app comes back, and need no delay. An action named `x:subscribe` gets `x:unsubscribe` when the
  last placement leaves; other actions are never unsubscribed (pass `unsubscribeAction` to change that).
- All placements of an app in one tab (page, System Center panel, health) share one socket: use the app's single
  `BrowserWebSocketManager` subclass in every `WebSocketProvider`. Each provider makes its own client, so each
  placement gets its own listeners and its own snapshot, and the socket closes when the last one unmounts.
  Code outside React can still send with the manager (`manager.sendMessage`).
