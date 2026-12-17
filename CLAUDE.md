# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

UXP (Unified Experience Platform) is a TypeScript monorepo that acts as a reverse proxy platform, integrating multiple remote web applications under a single UI using Shadow DOM for isolation. It manages a home environment with apps for home automation (UHN), music (AUD), video (VID), photos (PIC), house documentation (H2C), and a demo app.

## Common Commands

### Development
```bash
./devserver.sh start    # Start full dev environment (tmux session with all services)
./devserver.sh stop     # Stop dev environment and Docker containers
pnpm run watch          # Build shared libraries in watch mode (needed for dev)
```

### Individual Services
```bash
pnpm run start:bff          # UXP backend (Fastify on port 3001)
pnpm run start:app          # UXP frontend (Webpack dev server)
pnpm run start:h2c-bff      # H2C backend
pnpm run start:h2c-app      # H2C frontend
pnpm run start:uhn-master   # UHN home automation master service
pnpm run start:uhn-app      # UHN frontend
pnpm run start:demo-bff     # Demo backend
pnpm run start:demo-app     # Demo frontend
pnpm run start:aud-bff      # AUD (audio) backend
pnpm run start:aud-app      # AUD frontend
pnpm run start:vid-bff      # VID (video) backend
pnpm run start:vid-app      # VID frontend
pnpm run start:pic-bff      # PIC (photo) backend
pnpm run start:pic-app      # PIC frontend
```

### Build & Quality
```bash
pnpm run build          # Build all packages
pnpm run clean          # Clean all dist/build dirs (run twice if devserver is on)
pnpm run lint           # ESLint across all packages
pnpm run lint:fix       # ESLint with auto-fix
pnpm run format         # Prettier format all files
pnpm run format:check   # Check formatting without writing
```

### Production
```bash
./compose.sh build      # Docker multi-stage build
./compose.sh up         # Start production stack
./compose.sh down       # Stop production stack
```

### Database (TypeORM migrations)
```bash
# Run from root with env vars loaded, or via devserver which handles this automatically
pnpm --filter @uxp/bff run typeorm:run        # Run UXP migrations
pnpm --filter @uxp/bff run typeorm:generate   # Generate migration from entity changes
pnpm --filter @h2c/bff run typeorm:run        # Run H2C migrations
./mysql.sh                                     # Direct MySQL shell access
```

### Package-level Lint
```bash
pnpm --filter @uxp/bff run lint       # Lint a specific package
pnpm --filter @uxp/ui run lint:fix    # Fix lint in a specific package
```

## Architecture

### Monorepo Layout (pnpm workspaces)

All packages live under `packages/`. Each app domain has up to three packages following a consistent pattern:

| Domain | UI (frontend) | BFF (backend) | Common (shared types) |
|--------|--------------|---------------|----------------------|
| **UXP** (platform) | `uxp-ui` | `uxp-bff` | `uxp-common` |
| **H2C** (house docs) | `h2c-ui` | `h2c-bff` | `h2c-common` |
| **UHN** (home automation) | `uhn-ui` | `uhn-master` | `uhn-common` |
| **Demo** | `demo-ui` | `demo-bff` | `demo-common` |
| **AUD** (audio) | `aud-ui` | `aud-bff` | — (added when first shared types exist) |
| **VID** (video) | `vid-ui` | `vid-bff` | `vid-common` |
| **PIC** (photo) | `pic-ui` | `pic-bff` | `pic-common` |

Cross-cutting packages:
- **`uxp-bff-common`** — Shared backend utilities (Fastify plugins, TypeORM helpers) used by all BFFs
- **`uxp-ui-lib`** — Shared React components (MUI-based, Tiptap editor) used by all UIs
- **`uxp-common`** — Types and utilities shared across the entire platform (UI + BFF + remote apps)
- **`uhn-blueprint`** — Blueprint/configuration system for UHN devices and rules
- **`uhn-rule-runtime`** — Rule execution engine with sandbox management
- **`tools`** — Build utilities (style insertion for Shadow DOM, etc.)

### Remote App Integration Pattern

UXP fetches remote app HTML via reverse proxy, rewrites resource URLs, and renders apps inside Shadow DOM containers. Remote apps receive configuration through `data-*` attributes (`data-base-url`, `data-ws-path`, `data-base-route-path`, `data-uxp-content-id`, `data-app-option`). See `docs/uxp/` for detailed architectural documentation, and `docs/uxp/adding-a-remote-app.md` for the step-by-step checklist to add a new remote app.

### Shared Browser Globals

React, ReactDOM, Emotion, and Axios are provided as browser globals by the platform (configured in `webpack.config.base.cjs` as externals). Remote apps must not bundle these libraries. Shared libs are in `public/static/libs/` and downloaded via `./download-scripts.sh`.

### Backend Pattern (BFF)

All BFFs use Fastify 5 with TypeORM and MySQL. Source structure follows:
- `src/features/` — Domain logic grouped by feature
- `src/services/` — Business logic and external integrations
- `src/repositories/` — Data access layer
- `src/db/` — Entity definitions and migrations
- `src/config/` — Configuration
- `src/websocket/` — WebSocket handlers (where applicable)

BFFs run in dev via `tsx watch` and require environment variables from `.env.dev`.

### Frontend Pattern (UI)

All UIs use React 18, MUI 6, and Webpack 5. UXP UI additionally uses Redux Toolkit and React Router 7. CSS isolation for remote apps uses a custom style-loader insert function (`packages/tools/src/insert-function.cjs`) that targets Shadow DOM containers.

### UHN Rule Engine

The home automation system uses an MQTT-based architecture with a master-edge pattern. Rules are written in TypeScript, compiled via ts-morph, and executed in isolated Go-based sandboxes. Architecture details are in `uhn-rule-engine-architecture.md`.

## Key Configuration

- **TypeScript**: Strict mode, ES2021 target, path aliases defined in root `tsconfig.json` (e.g., `@uxp/common`, `@h2c/common`, `@uhn/blueprint`)
- **ESLint**: Flat config (ESLint 9). Separate configs for UI (`eslint.ui.config.js`), BFF (`eslint.bff.config.js`), and common (`eslint.common.config.js`) packages. `no-explicit-any` is warn, unused vars with `_` prefix are ignored.
- **Prettier**: Configured in `.prettierrc`, run with `pnpm format` / `pnpm format:check` (no commit hooks)
- **Environment**: `.env.template` documents all required variables. Copy to `.env.dev`/`.env.prod`. BFFs need `DATABASE_HOST`, `JWT_SECRET`, and app-specific DB credentials.

## UHN Design Principles

**Single control path — UI must never bypass the rule system.**

All system behavior flows through: `emitSignal(resource) → rule → resource`. This applies to physical buttons, UI interactions, voice commands, and API calls equally. InteractionViews simulate physical interaction (e.g., pressing a button) rather than controlling resources directly. This ensures rules always fire and side effects are never skipped. Action events from `actionInput` resources (Zigbee button presses, remote control actions) follow the same principle: `action → rule → resource`.

**Resource types include `actionInput` for transient events.** Unlike other physical resources, `actionInput` has no persistent state — it represents one-shot device events (e.g., Zigbee button presses). Actions bypass the P/S/C state model and are consumed by rules via `.onAction()` triggers.

**`viewCommand()` is the standard factory for view commands.** It provides named parameter syntax with type-safe overloads that constrain resource types per command type. Supports toggle, tap, longPress, setAnalog, clearTimer, and action command types.

**`sideEffects` on views handle Zigbee binding coexistence.** When a physical button controls a device via Zigbee binding AND reports to Z2M for rules, the UI view needs both paths: the primary command controls the device directly, and `sideEffects` fires the corresponding action events so rules also execute from the UI. Side effects fire from tile tap, command palette, and voice commands.

**Command palette and UI actions must only target location-assigned items.** If a view, resource, or scene is assigned to a location, it means the blueprint author intentionally exposed it as a user interaction point with proper rule chains backing it. Items that exist only in the technical section are for inspection, not interaction. Generating commands that bypass this (e.g., sending directly to a relay instead of through its view/button) would skip rules and miss side effects.

See `docs/uhn/design/architecture.md` for the full architectural model (resources, rules, views, scenes, locations).

## Known Future Caveats

**Mi-Light / unreliable-state devices**: Mi-Light bulbs (and similar) accept commands but don't report state back. The UI's `item.active` only reflects the last command UHN sent, not the physical truth (e.g. someone used the physical remote). The voice command noop check (`useVoiceCommandResolver.ts`) currently trusts `item.active` and says "already on/off" — this will give wrong results for these devices. When Mi-Light resource types are added, introduce a `stateReliable` flag (from the blueprint) that flows through to `PaletteItem` so the noop check can be skipped. There is a TODO comment in `useVoiceCommandResolver.ts` marking the exact location. Voice status answers (`statusAnswer.ts`) and the status read out on locate have the same problem: they state the last command as fact until the flag exists.

## Infrastructure

- **Docker Compose**: MySQL 8.0 (`db-server`), Mosquitto MQTT broker (`mqtt`), plus app containers
- **Nginx**: Reverse proxy for production (config in `nginx/`)
- **MQTT**: Used by UHN for device communication (dev port 2883)
- **Development requires**: Docker (for MySQL + MQTT), pnpm, Node.js 22, tmux (for devserver.sh)
