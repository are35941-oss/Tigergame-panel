# tigergp Node Daemon (Worker Agent)

Lightweight agent that runs on each remote host machine, accepts signed/authenticated commands from the central `tigergp` Control Panel, manages local Docker containers (or JVM processes), and streams real-time logs and metrics directly to authorized browsers over WebSockets.

## Setup on a Second Machine

1. Copy the `daemon/` directory to your remote server (`/opt/tigergp-daemon`).
2. Install dependencies:
   ```bash
   cd /opt/tigergp-daemon && npm install && npm run build
   ```
3. In the central Panel (**Nodes -> Add Remote Node**), generate a node entry and copy the one-time `DAEMON_TOKEN`.
4. Configure `.env`:
   ```bash
   cp .env.example .env
   # Set DAEMON_TOKEN, PANEL_WS_JWT_SECRET (matching Panel DAEMON_WS_SECRET/JWT_SECRET), and DATA_DIR
   ```
5. Start the daemon (`npm start`) or register it as a `systemd` service, open firewall ports (`8080/tcp` for Panel->Daemon/WSS + `25565:25600/tcp,udp` for Minecraft), and add IP/Port allocations in the Panel.
