# Unified Experience Platform (UXP)

*A self-hosted platform that puts separate web apps behind one site and one login.*

**UXP** is a platform that puts several separate web applications behind one site and one login. It acts as a
reverse proxy: each application runs as its own service (a *remote app*), and UXP fetches it, rewrites its
resource URLs, and renders it inside the shell using a Shadow DOM for style isolation. Users see one site,
one navigation and one set of roles, whatever the apps behind it are built with.

It was built for one household, and it has grown into a set of apps for home automation, music, video and house
documentation. The platform itself is not tied to those apps: they are remote apps that follow a small contract,
and others can be added the same way.

## Backstory: How UXP Was Born

The idea for the Unified Experience Platform (UXP) emerged from a very personal and practical challenge I faced in my own home. Over the years, I’ve built and deployed various applications running on Raspberry Pi devices and Arduino-compatible microprocessors to manage different aspects of our house. While these applications worked well individually, they operated under different names and interfaces, making it difficult to teach my family where to access them or how to use them. What was second nature to me felt overwhelming and confusing to everyone else.

Initially, I explored existing solutions in the hope of finding a platform that could unify these applications. However, I found that many of them either lacked the flexibility I needed or relied on technologies that felt overly complex or outdated. Some solutions were tied to specific ecosystems, limiting their extensibility, while others required significant effort to adapt to my unique requirements. None of them provided the seamless integration or intuitive user experience I envisioned.

As my needs grew, I realized the importance of creating new applications tailored to specific tasks, such as the H2C project—a digital "talon kirja" required by Finnish law for detached houses. This need for specialized applications highlighted the lack of a unified system for managing and accessing them. At the same time, my home automation setup was beginning to show its age, and introducing newer devices to the mix exposed limitations in the existing UI.

On top of these challenges, I wanted dashboards to provide an easy way to visualize and monitor key metrics, such as temperature, electricity consumption, and even real-time electricity prices. The lack of a single interface for gathering and displaying this data made the setup feel fragmented and disjointed.

From these challenges came the inspiration for UXP: a unified, modular platform that could seamlessly integrate all these applications, new and old, into one cohesive and intuitive user experience. And what is more fun than building your own tailored solution? By leveraging modern technologies like reverse proxy integration, Shadow DOM rendering, and centralized role-based access management, I aim to create a platform that not only simplifies life for my family but also serves as a powerful tool for anyone managing multiple applications in their own environment.

## What UXP provides

- **Shell and reverse proxy**: remote apps are fetched, their resource URLs rewritten, and rendered in a Shadow DOM so styles do not leak either way.
- **Page composition**: a page can mix remote apps, internal components and dashboards.
- **Roles and access**: routes and content are limited by user group; login with token refresh.
- **HTTP and WebSocket proxying**: remote app APIs and WebSockets go through UXP (one WebSocket per app per tab, with reconnect, queueing and token refresh).
- **Platform health and notifications**: health checks of the services, with email notifications and live status in the UI.
- **Theming**: shared themes with optional effects and sounds.
- **Standalone remote apps**: every remote app can also run on its own during development.
- **Configuration**: apps, pages, routes and platform settings are defined in typed config files, per environment.

## Apps built on UXP

Short summaries; each app has its own documentation for details.

- **UHN** (home automation): a master service talking to edge services over MQTT. The edge is a Go program that lives in its own repository, [fisaks/uhn](https://github.com/fisaks/uhn). A *blueprint* describes resources, rules, views, scenes, locations and schedules; rules are TypeScript and run in a sandboxed runtime. Supports IHC controllers, Modbus devices (RTU over serial, and TCP), Zigbee devices (through Zigbee2MQTT), Mi-Light lamps and electricity price data, with a command palette and voice commands in the UI. See [`docs/uhn`](docs/uhn/blueprint-authoring-guide.md).
- **AUD** (music): a simple central house sound system: one amplifier feeding the rooms through passive speaker selectors, with in-wall volume controls (passive attenuators) in each room. It plays the music library and audiobooks on a Raspberry Pi into an amplifier, plays Spotify on the same output, controls the amplifier including its FM tuner, and follows what is cast to a Chromecast. Playlists, history and search, and audiobooks can be played in the browser. See [`docs/aud`](docs/aud/index.md).
- **VID** (video): home videos, films, TV series and children's films, played in the browser, in a separate player tab or on Chromecasts, alone or in groups. Queues and playlists, upload from a phone, a Windows agent ([disc-rip-agent](https://github.com/fisaks/disc-rip-agent), written in Go) that rips discs, TMDB metadata, subtitles, audio track choice, and resume with next episode. See [`docs/vid`](docs/vid/index.md).
- **PIC** (photos): a shared house photo library. Photos are read from a folder into MySQL (date from EXIF, file name or file time), with thumbnails and previews made on demand, and shown on a timeline by day with a scrub bar and a full-screen viewer with swipe and zoom. Favorites (per user), captions, tags, albums, non-destructive rotate, a 30-day Trash and search (Meilisearch, with OR and minus). The files themselves are never changed. See [`docs/pic`](docs/pic/index.md).
- **H2C** (House2Care): a digital "talon kirja", the house documentation required by Finnish law for detached houses. Work in progress and not usable yet.
- **Demo**: a small sample remote app that shows the contract.

## Architecture

```mermaid
flowchart TB
    Browser["Browser<br/>UXP shell + remote apps in Shadow DOM"]

    subgraph Platform["UXP platform"]
        Pub["web-pub (nginx)<br/>HTTPS, shell bundle"]
        BFF["UXP BFF<br/>auth, roles, health<br/>HTTP + WebSocket proxy"]
        Remote["web-remote (nginx)<br/>remote app bundles<br/>routes /api and /ws-api per app"]
        Pub --> BFF --> Remote
    end

    subgraph Apps["Remote app backends"]
        UHN["UHN master"]
        AUD["AUD BFF"]
        VID["VID BFF"]
        PIC["PIC BFF"]
        Other["H2C, Demo, ..."]
    end

    subgraph Shared["Platform shared services"]
        DB[("MySQL")]
        MQTT["MQTT broker"]
        Meili["Meilisearch"]
        Loki["Loki, Grafana<br/>(optional)"]
    end

    subgraph Outside["Separate machines near the devices, on the same LAN"]
        Edge["UHN edge (Go)<br/>IHC, Modbus RTU and TCP,<br/>Zigbee via Z2M, Mi-Light"]
        Pi["Music Pi<br/>amplifier, Chromecast"]
        Rip["Disc rip agent<br/>(Go, Windows)"]
    end

    Browser --> Pub
    Remote --> UHN & AUD & VID & PIC & Other

    BFF --> DB
    UHN & AUD & VID & PIC & Other --> DB
    UHN <--> MQTT
    Edge <--> MQTT
    AUD & PIC --> Meili
    AUD -.-> Pi
    VID <-.-> Rip
    Apps -.->|logs| Loki

    linkStyle default stroke:#888,stroke-width:1.5px
```

The browser only talks to UXP. The UXP BFF fetches a remote app's HTML entry from web-remote, rewrites its asset URLs
to go back through itself, and the shell renders it in a Shadow DOM. The app's API calls and WebSockets take the same
path, and the BFF checks the user and roles before forwarding them. web-remote maps each app's `/api` and `/ws-api`
to its backend, so the BFF does not need to know the app containers.

The platform shared services (MySQL, MQTT, Meilisearch, Loki) are not behind the BFF. Each app backend connects to
them itself, using settings from its own environment. See [platform services](docs/uxp/platform-services.md) and the
[deployment guide](docs/uxp/deployment-guide.md).

## Internal Architecture Documentation

UXP includes a set of **internal architectural documents** that describe
how the platform works at a conceptual and runtime level.

These documents capture design intent, trade-offs, and non-obvious behavior
such as Shadow DOM integration, resource proxying, WebSocket handling,
styling isolation, and remote app lifecycles.

👉 **Read the internal documentation index:**
(https://github.com/fisaks/uxp/blob/main/docs/uxp/index.md)

## Using UXP for something else

What you get: the shell, navigation, auth and roles, proxying, health monitoring and theming. A new remote app is
a React frontend plus an optional backend; see [adding a remote app](docs/uxp/adding-a-remote-app.md) and the
[remote app contract](docs/uxp/remote-app-contract.md).

What a remote app must follow, and the limits to expect:

- React, Emotion and Axios are provided by the shell as browser globals, so a remote app does not bundle them.
- The app is configured through `data-*` attributes and should also work standalone.
- Shadow DOM has quirks, for example MUI portals need the shadow container (`usePortalContainerRef()`).
- Single tenant: one installation serves one organisation or household.
- MySQL is the database.
- The existing apps are written for one household's needs, so treat them as examples rather than general products.

## Project Structure

A **TypeScript** monorepo (pnpm) with these packages:

**Platform**
- **`uxp-ui`**: the shell frontend.
- **`uxp-bff`**: backend for the shell: auth, roles, proxying, health.
- **`uxp-common`**: types and utilities shared by the shell, its backend and remote apps.
- **`uxp-bff-common`**: backend utilities for remote app backends.
- **`uxp-ui-lib`**: shared UI components for the shell and remote apps.
- **`uxp-config`**, **`uxp-config-dev`**: platform config types and the development config.
- **`tools`**: miscellaneous tools and utilities.

**UHN (home automation)**
- **`uhn-master`**: state aggregation, rule runtime, WebSocket API.
- **`uhn-rule-runtime`**: rule engine, runs sandboxed and loads compiled blueprints.
- **`uhn-blueprint`**: blueprint type system for resources, rules, views, scenes and locations.
- **`uhn-blueprint-tools`**: CLI tools for blueprint projects (device import, resource/view generation).
- **`uhn-common`**: shared types (runtime IPC, WebSocket messages, resource state).
- **`uhn-ui`**: frontend: views, locations, command palette, voice commands.

**AUD (music)**: `aud-ui`, `aud-bff`, `aud-common`

**VID (video)**: `vid-ui`, `vid-bff`, `vid-common`

**PIC (photos)**: `pic-ui`, `pic-bff`, `pic-common`

**H2C (house documentation)**: `h2c-ui`, `h2c-bff`, `h2c-common`

**Demo**: `demo-ui`, `demo-bff`, `demo-common`

## Setup

1. Copy the `.env.template` file to create `.env.dev` and `.env.prod` files:

    ```sh
    cp .env.template .env.dev
    cp .env.template .env.prod

    ```

2. Update the environment variables in `.env.dev` and `.env.prod` as needed:

    - For development, set `DATABASE_HOST` to `localhost`.
    - For production, set `DATABASE_HOST` to match the Docker Compose host name for the MySQL image.

## Development environment

UXP currently provides some shared libraries as browser globals to reduce
remote app bundle size. these libraries need to b e downloaded one time 

`download-scripts.sh`

To start the development environment, run:

> Starts the development server in a tmux session with multiple windows for different services

```sh
devserver.sh
```

### Stop

Press `Ctrl-b + d` to detach the session, then run the following command to stop the development server:

```sh
devserver.sh stop
```

## Create Production build

To create a production build, run:

```
./compose.sh build
```

## Start and Stop Production Build

```
./compose.sh up
./compose.sh down

```

## Additional Information

- Ensure you have Docker and Docker Compose installed on your machine.
- Use pnpm for package management. Install it globally if you haven't already:
    ```sh
    npm install -g pnpm
    ```

## Troubleshooting

If you encounter any issues, check the logs for more information:

- Ensure all environment variables are correctly set in the .env files.
- Check the Docker Compose logs:
    ```sh
    docker compose logs
    ```
- Run the following scripts to check logs for specific services:
    ```sh
    ./log.sh <service>
    ```
- Run the following scripts to open a shell in specific services:
    ```sh
    ./shell.sh <service>
    ```
- Run the following scripts to access the database:
    ```sh
    ./mysql.sh
    ```

## License

UXP is released under the [MIT License](LICENSE).

The exception is the images in `packages/uxp-ui/static/` (Star Wars and Witcher artwork). They belong to their respective owners, are not covered by the MIT license, and will be removed on request.

## Navigating the tmux Environment

- **Detach the tmux Session:** Press `Ctrl+b` and then `d` to detach the session while leaving the processes running.
- **Switch Between Panes:** Use `Ctrl+b` followed by an `arrow key` to switch between panes.
- **Toggle Pane Size:** To make the current pane the whole window, press `Ctrl+b` and then `z`. To toggle back, press `Ctrl+b` and then `z` again.
- **Reattach to the tmux Session:** Run `tmux attach-session -t uxp-dev` or just `devserver.sh`.
- **Kill the tmux Session:** Exit all panes or kill the session with `tmux kill-session -t uxp-dev` or just `devserver.sh stop`.

`tmux kill-session -t uxp-dev` or just `devserver.sh stop`

`tmux kill-server` Will kill the whole tmux server
