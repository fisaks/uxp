# UXP Internal Documentation

This documentation provides a **high-level architectural overview** of the UXP platform.
It is written as internal notes to preserve design intent and hard-earned knowledge.

This is **not API documentation**. Field-level behavior is documented in code via JSDoc.

---

## How to read this documentation

UXP is built around a small set of deliberately separated concepts:

- apps
- pages
- routes
- navigation
- runtime loading
- styling

Each document focuses on one concept group.
Start with the overview, then jump to the area relevant to your task.

---

## Documents

- [Configuration overview](./configuration-overview.md)
- [Platform config](./platform-config.md)
- [Apps and pages](./apps-and-pages.md)
- [Routing and navigation](./routing-and-navigation.md)
- [System capabilities](./system_capabilities.md)
- [Remote app contract](./remote-app-contract.md)
- [Remote app runtime](./remote-app-runtime.md)
- [Resource proxying](./resource-proxying.md)
- [Websocket proxying](./websocket-proxying.md)
- [REST or WebSocket](./rest-or-websocket.md)
- [Styling model](./styling-model.md)
- [UXP Browser Contract](./uxp-browser-contract.md)
- [Notification and platform health](./notification-and-health.md)
- [Platform services for remote apps](./platform-services.md)
- [Deployment guide](./deployment-guide.md)
- [Adding a remote app](./adding-a-remote-app.md)

---

## Design philosophy

UXP optimizes for:
- explicit contracts over magic
- runtime flexibility over build-time coupling
- functional isolation over perfect isolation

Some parts of the system are intentionally manual.
This keeps the platform debuggable and understandable long-term.
