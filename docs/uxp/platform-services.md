# Platform services for remote apps

A remote app has its own BFF. The platform does not proxy MQTT, MySQL or search for it: the BFF reads the address
and credentials from its environment and talks to the service itself, with a client (for Meilisearch `SearchService` in `uxp-bff-common`).

| Service     | Environment                                                                  | Helper                         |
| ----------- | ---------------------------------------------------------------------------- | ------------------------------ |
| MQTT        | `UHN_MQTT_BROKER_URL` (UHN)                                                  | the app's own client           |
| MySQL       | `DATABASE_HOST`, `DATABASE_PORT`, `MYSQL_<APP>_DATABASE/_USER/_PASSWORD`     | TypeORM helpers in `uxp-bff-common` |
| Meilisearch | `MEILI_URL`, `MEILI_API_KEY`                                                 | `SearchService` in `uxp-bff-common` |
| Another app's BFF | the other BFF's URL (`PIC_AUD_URL`, `PIC_VID_URL`)                      | `serviceAuthHeader`, `requireServiceCaller` in `uxp-bff-common` |

A service whose variables are unset is off, and the app has to work without it.

## Meilisearch

Meilisearch is a shared server with one master key. The master key is for administration only.

- **Index names** are `<app>_<kind>` (`aud_tracks`). An app only works on its own prefix.
- **Scoped key:** each app gets an API key limited to its prefix and to the actions it needs. The key is made
  with the master key (`SearchService.ensureScopedKey`, or a call to `POST /keys` in the deployment) and only
  the scoped key goes to the app's environment. In development the BFF may hold the master key and make its key
  at start.
- A key's actions cannot be changed: delete the key and make it again.
- **Data is rebuildable:** an app indexes from its own source of truth at start and on change, so the volume
  needs no backup.
- `SearchService` is generic: `ensureIndex` (settings, synonyms, stop words), `replaceDocuments`,
  `multiSearch`, `federatedSearch`, `health`. Failures of Meilisearch are returned or thrown, not hidden: the
  app decides what "search unavailable" means. It does not report to the platform health (see
  [Notification and platform health](./notification-and-health.md)).

The first user is AUD, see `docs/aud/search.md`.

## Calls between apps

One BFF can call another one's service routes (PIC fetches songs from AUD and sends a video to VID). These routes are
registered with `service: { target, callers }` in `@Route`: no cookie or user JWT is accepted, only a service token.

```mermaid
%%{init: {'themeVariables': {'signalColor': '#8b949e', 'signalTextColor': '#8b949e', 'actorLineColor': '#8b949e', 'loopTextColor': '#8b949e', 'labelBoxBorderColor': '#8b949e'}}}%%
sequenceDiagram
    participant A as caller BFF (pic-bff)
    participant B as target BFF (aud-bff, vid-bff)
    A->>A: serviceAuthHeader(caller, target, method, path, user)
    A->>B: request with Authorization: Service caller.exp.user.signature
    B->>B: requireServiceCaller: same target, caller allowed, method and path match, exp within a minute (30 s skew)
    B-->>A: answer (the user is the one named in the token)
```

- The key is `HMAC(JWT_SECRET, "service:" + target)`, so every BFF of the platform must have the same `JWT_SECRET`, and a token
  made for one target is useless at another and can never pass as a user JWT or a stream link.
- The signature covers caller, expiry, user, method and path (the path as the receiver sees it, with `/api`). The query and
  the body are not signed. A token lives 60 seconds, so the clocks of the hosts must agree within about 30 seconds.
- The user is the username of the person the call is for (empty when none). The receiver uses it as the owner of what it
  creates, never as proof of rights: a service is not an admin.
- A wrong, missing or expired token gives 401; when only the time is out of range the log says to check the clocks.

The routes of AUD are in `docs/aud/library.md` and those of VID in `docs/vid/upload.md`.

## Extensions

An app can let code that is not part of the app add to it (a new source of something, for instance). `loadExtensions` in
`uxp-bff-common` finds that code in a folder and hands it what the app chooses to offer.

```ts
await loadExtensions({ dir: process.env.APP_EXTENSIONS_DIR, createContext: (id) => ({ /* what the app offers an extension */ }) });
```

- Every subfolder of `dir` with a `package.json` that has a `main` is an extension. Folders without `main` and plain files are left alone.
- `main` is a CommonJS module that exports `{ apiVersion: 1, id, register(context) }` (`module.exports` or `default`).
  `register` may be async. The context is made per extension (`createContext(id)`), so it can hold the extension's own
  folder for files.
- An extension that fails is logged with its folder name and skipped, and the app starts anyway: it does not load, it has
  the wrong shape or `apiVersion`, its `id` is taken, or `register` throws. Folders load in name order.
- No `dir` loads nothing; a `dir` that cannot be read logs a warning.
- The extension runs with the rights of the app. The folder must not be writable by the app's own user.
- The extension is built against the app's context type, so what an app offers (and its version) is in that app's docs.

