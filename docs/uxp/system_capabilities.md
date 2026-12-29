
## System capabilities (system-level navigation)

UXP exposes **system capabilities** for remote apps that opt in.
This allows remote apps to participate in **system-level UI surfaces**
such as health views or control panels.

System capabilities are **not routes** and **not page navigation**.

They represent **feature availability** per remote app.

---

### Capability discovery

System capabilities are resolved server-side and exposed as structured metadata.

**Implementation**
- [NavigationService.getSystemCapabilities](https://github.com/fisaks/uxp/blob/main/packages/uxp-bff/src/services/navigation.service.ts)

At runtime:

1. All active apps are loaded
2. Each app is inspected for declared capabilities
3. Apps without system capabilities are excluded
4. The remaining apps are sorted and exposed to the client

Example response:

```json
{
  "system": [
    {
      "appId": "uhn",
      "appName": "UHN",
      "capabilities": {
        "health": true,
        "systemPanel": true
      }
    }
  ]
}
```

---

### Declaring system capabilities

System capabilities are declared via **app configuration**.

An app may expose:
- `health` – participates in system health views
- `systemPanel` – participates in system management UI

Optional configuration:
- `systemSortOrder` – controls ordering in system UIs

Apps that do not declare any system capabilities are ignored.

---

### App settings in My Settings

An app can also contribute a **settings view** to the user's **My Settings** page.
This is separate from system capabilities: it is per user, not platform level.

Declare it in the app configuration:
- `settingsEntry` – HTML entry (e.g. `settings.html`) whose root has
  `data-app-option='{"main": "SettingsView"}'`
- `settingsLabel` – optional, the name in the navigation (default: the app name)
- `settingsSortOrder` – optional, lower numbers first

Behavior:
- My Settings is a left-navigation page. **General** (language) and **Theme** (theme, effects) are always first,
  followed by one entry per app that declares `settingsEntry`, named by `settingsLabel`, else the app name
  (route `/my-settings/<appId>`).
- The navigation response lists these apps in `settings` (`appId`, `appName`);
  guests get an empty list.
- UXP fetches the entry HTML from `GET /system/index/<appId>/settings` and mounts it
  like the System Center view. The view is a leaf: UXP owns the router, the app
  does not get sub-navigation (one entry per app).
- The settings themselves are owned by the remote app and stored by its own BFF;
  UXP only renders the UI. The view calls the app's BFF with the user's normal session.

---

### App pages in the Control Panel

An app can also contribute an **admin page** to the **Control Panel** (admins only).
This is a third thing, separate from both of the above: the Control Panel is for
**configuration of the whole install**, My Settings is per user, and the System
Center shows live status and actions.

Declare it in the app configuration:
- `adminEntry` – HTML entry (e.g. `admin.html`) whose root has
  `data-app-option='{"main": "AdminView"}'`
- `adminLabel` – optional, the name in the navigation (default: the app name)
- `adminSortOrder` – optional, lower numbers first

Behavior:
- The Control Panel shows its own pages first (Global Settings, Notifications, Health Checks,
  New User Requests, Users), then one entry per app that declares `adminEntry`
  (route `/control-panel/<appId>`).
- The navigation response lists these apps in `admin` (`appId`, `appName`); it is empty
  unless the user is an admin.
- UXP fetches the entry HTML from `GET /system/index/<appId>/admin` (refused for non-admins)
  and mounts it like the My Settings view. The page is a leaf: UXP owns the router.
- The settings are owned by the remote app and stored by its own BFF; the app's routes must
  check the `admin` role themselves.

---

### Design intent

System capabilities intentionally:

- are **independent of routes**
- do **not** affect page composition
- do **not** participate in route tags
- describe **what an app can do**, not *where it is rendered*

This allows UXP to build:
- global system dashboards
- control panels
- health overviews

without coupling them to routing or navigation structure.

---

### Mental model

> **Routes** define user navigation  
> **Tags** organize menus  
> **System capabilities** describe platform-level features

They solve different problems and are resolved independently.