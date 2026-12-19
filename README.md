# tigergp

**tigergp** is a distributed, multi-node Minecraft and game server hosting control panel built with **React**, **TypeScript**, **Express**, **Socket.IO**, and a standalone **Node Daemon (Worker Agent)** — styled in a unified **Blue · Emerald Green · Cyan · Golden** theme.

Repository: **https://github.com/are35941-oss/Tigergame-panel**

---

## Features

- **Controller–Daemon Multi-Node Architecture**: Manage multiple remote worker host machines from one central Control Panel.
- **Auto-Scheduling & Port Allocation**: Automatically schedules new servers onto the online node with the most free RAM/disk and an unassigned IP/port allocation (`node_allocations`), or lets admins pick a target node/location manually.
- **Live Console & Telemetry Streaming**: Short-lived Panel-issued JWTs authenticate browser WebSocket connections for real-time console output, command dispatch, and CPU/RAM/player-count metrics.
- **Docker & Local JVM Execution**: Run Minecraft servers (Vanilla, Paper, Purpur, Spigot, Fabric, Forge, Velocity, BungeeCord) inside isolated Docker containers or local JVM processes, with automatic Java version selection and EULA acceptance.
- **Scoped File Manager & SFTP**: Browse, edit, upload, download, archive, and delete files strictly scoped to each server directory.
- **Pinggy SSH Tunnel & Playit Integration**: Expose Minecraft Java (TCP), Bedrock/Voice (UDP), or web maps (HTTP) publicly on port 443 via Pinggy SSH tunnels with live address extraction and optional `PINGGY_TOKEN`.
- **AI Builder & Server Assistant**: Generate ready-to-deploy Minecraft server blueprints (`PAPER`, `PURPUR`, `FABRIC`, `FORGE`, `VELOCITY`, etc.) and chat with diagnostics AI via Gemini (`GEMINI_API_KEY`) or any OpenAI-compatible provider (`AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`), plus Bearer `tigergp-...` API key automation on `/api/ai/*`.
- **Fault Tolerance**: Background node health monitor automatically marks unreachable nodes `offline` and surfaces clear, graceful UI feedback when a server's host node is offline or under maintenance.
- **Automated Linux Installer & One-Click Updater (`install.sh`)**: Single interactive/CLI script to deploy the Control Panel, Remote Node Daemon, or Both — plus one-click GitHub updates with config backups and automatic `dist/` rollback.

---

## Architecture

```text
+-------------------+       HTTPS + JWT        +-------------------------+
|                   | -----------------------> |                         |
|  Admin / Player   |                          |   tigergp Control Panel |
|     Browser       | <=== WSS + Short-Lived   |   (React + Express UI,  |
|                   |      Console JWT ====>   |   Scheduler, Auth, API) |
+-------------------+   (Direct or Proxied)    +-------------------------+
         ^                                                  |
         |                                                  | HTTPS + Bearer
         |  WSS Live Logs & Metrics                         | DAEMON_TOKEN
         |                                                  v
         |                                     +-------------------------+
         +-----------------------------------> |   tigergp Node Daemon   |
                                               |  (Remote Worker Agent)  |
                                               |  Docker / JVM + Files   |
                                               +-------------------------+
```

---

## Quick Start (Automated Installer)

Clone the repository and run `install.sh` as `root`:

```bash
git clone https://github.com/are35941-oss/Tigergame-panel.git
cd Tigergame-panel
sudo bash install.sh
```

### Interactive Menu Options
1. **Install tigergp Control Panel** (`--panel`) — Installs Node.js 20+, Docker/OpenJDK 21, dependencies, builds the app, generates `JWT_SECRET` & `DAEMON_WS_SECRET`, and registers `tigergp-panel.service` on port `3000`.
2. **Install tigergp Node Daemon** (`--daemon`) — Installs the worker agent (`tigergp-daemon.service`) on a remote machine on port `8080` and opens Minecraft ports (`25565:25600/tcp,udp`).
3. **Install Both (All-in-One)** (`--both`) — Installs and links both the Control Panel and local Node Daemon on the same host.
4. **One-Click Panel Updater** (`--one-click-update`) — Backs up `.env` & `.data`, pulls the latest code from GitHub, rebuilds with automatic `dist/` rollback on error, restarts services, and runs a health check.
5. **Update from Local Directory** (`--update`)
6. **Create Admin / Owner User** (`--create-admin`) — Creates an owner/admin account interactively.
7. **Restart tigergp Services** (`--restart`)
8. **Uninstall systemd Services** (`--uninstall`)

**One-Click Update from anywhere:**
```bash
curl -fsSL https://raw.githubusercontent.com/are35941-oss/Tigergame-panel/main/install.sh | sudo bash -s -- --one-click-update
```

### Non-Interactive Examples

**Install Control Panel only:**
```bash
sudo bash install.sh --panel --non-interactive --port=3000 --runtime=docker --app-url="https://panel.example.com"
```

**Install Remote Node Daemon on a second server:**
1. In your Panel, open **Nodes → Add Remote Node**, enter the node's IP/FQDN and port (`8080`), and copy the generated one-time `DAEMON_TOKEN`.
2. On the second machine, clone the repository and run:
```bash
git clone https://github.com/are35941-oss/Tigergame-panel.git
cd Tigergame-panel
sudo bash install.sh --daemon --non-interactive \
  --daemon-port=8080 \
  --daemon-token="YOUR_NODE_SETUP_TOKEN" \
  --ws-secret="MATCHING_PANEL_DAEMON_WS_SECRET" \
  --panel-url="https://panel.example.com"
```

Run `bash install.sh --help` for all CLI flags (`--panel-dir`, `--daemon-dir`, `--data-dir`, `--in-place`, `--skip-firewall`, etc.).

---

## Manual Setup & Development

### Control Panel

```bash
git clone https://github.com/are35941-oss/Tigergame-panel.git
cd Tigergame-panel
npm install
```

Create an admin/owner user:
```bash
npm run createuser
```

Run in development mode (port `3000`):
```bash
npm run dev
```

Build & start in production:
```bash
npm run build
npm run start
```

### Node Daemon (Manual)

See [`daemon/README.md`](./daemon/README.md) for manual remote daemon setup:

```bash
cd daemon
npm install
npm run build
cp .env.example .env
npm start
```

---

## Project Structure

```text
Tigergame-panel/
├── src/                  # React frontend + Express Control Panel backend
│   ├── server/           # Auth, node client, scheduler, server controllers, routes
│   ├── pages/            # Dashboard, Nodes, CreateServer, ServerView, Admin, Profile
│   └── components/       # Console, FileManager, Layout, Modals
├── daemon/               # Standalone Remote Node Daemon (Express + WS + Docker/JVM)
├── migrations/           # PostgreSQL multi-node schema (nodes, node_allocations, servers)
├── scripts/              # CLI utilities (e.g. createuser.ts)
├── install.sh            # Unified Linux installer for Panel & Daemon
└── server.ts             # Control Panel server entrypoint
```

## Database Migration (PostgreSQL)

If deploying with PostgreSQL, apply [`migrations/001_multi_node.sql`](./migrations/001_multi_node.sql) to provision `nodes`, `node_allocations`, and `servers` node/allocation foreign keys.

---

## Useful Commands

| Script | Description |
| --- | --- |
| `npm run dev` | Start Control Panel in development mode (`tsx watch server.ts`) |
| `npm run build` | Build Vite client and bundle Express server (`dist/server.cjs`) |
| `npm run start` | Run production Control Panel (`node dist/server.cjs`) |
| `npm run createuser` | Create an admin/owner user account |
| `npm run lint` | Type-check TypeScript (`tsc --noEmit`) |

## License

ISC
