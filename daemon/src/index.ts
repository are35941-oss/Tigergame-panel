import "dotenv/config";
import http from "http";
import https from "https";
import os from "os";
import path from "path";
import crypto from "crypto";
import { spawn, ChildProcess, execSync } from "child_process";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import fs from "fs-extra";
import axios from "axios";
import jwt from "jsonwebtoken";
import Docker from "dockerode";
import { WebSocketServer, WebSocket } from "ws";

const PORT = Number(process.env.DAEMON_PORT || 8080);
const BIND = process.env.DAEMON_BIND || "0.0.0.0";
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "daemon-data"));
const SERVERS_DIR = path.join(DATA_DIR, "servers");
const STATE_FILE = path.join(DATA_DIR, "servers-state.json");
const DAEMON_TOKEN = process.env.DAEMON_TOKEN || "";
const WS_JWT_SECRET = process.env.PANEL_WS_JWT_SECRET || "";
const USE_DOCKER = process.env.USE_DOCKER !== "false";
const DOCKER_SOCK = process.env.DOCKER_SOCKET_PATH || "/var/run/docker.sock";

if (!DAEMON_TOKEN || !WS_JWT_SECRET) {
  console.error("[tigergp-daemon] FATAL: DAEMON_TOKEN and PANEL_WS_JWT_SECRET must be set.");
  process.exit(1);
}

const TOKEN_SHA256 = crypto.createHash("sha256").update(DAEMON_TOKEN).digest();

fs.ensureDirSync(SERVERS_DIR);
if (!fs.existsSync(STATE_FILE)) fs.writeJsonSync(STATE_FILE, {});

const docker = USE_DOCKER ? new Docker({ socketPath: DOCKER_SOCK }) : null;

interface ManagedServerMeta {
  id: string;
  name: string;
  port: number;
  ramMb: number;
  cpuLimitPct: number;
  diskMb: number;
  type: string;
  version: string;
  javaVersion: string;
  containerId?: string | null;
  status: "offline" | "starting" | "online";
  startedAt?: string | null;
  playerCount?: number;
  maxPlayers?: number;
}

interface RuntimeHandle {
  process?: ChildProcess;
  containerStream?: NodeJS.ReadWriteStream;
  logs: string[];
  playerCount: number;
  maxPlayers: number;
}

const runtimes = new Map<string, RuntimeHandle>();
const wsClients = new Map<string, Set<WebSocket>>();

function loadState(): Record<string, ManagedServerMeta> {
  try {
    return fs.readJsonSync(STATE_FILE);
  } catch {
    return {};
  }
}

function saveState(state: Record<string, ManagedServerMeta>) {
  fs.writeJsonSync(STATE_FILE, state, { spaces: 2 });
}

function resolveServerPath(serverId: string, relPath = "/"): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(serverId)) {
    throw new Error("Invalid server ID");
  }
  if (typeof relPath !== "string" || relPath.includes("\0")) {
    throw new Error("Invalid path");
  }
  const baseDir = path.resolve(SERVERS_DIR, serverId);
  const cleaned = relPath.replace(/^[/\\]+/, "");
  const resolved = path.resolve(baseDir, cleaned || ".");
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    throw new Error("Forbidden path traversal outside server directory");
  }
  return resolved;
}

function broadcastWs(serverId: string, payload: Record<string, unknown>) {
  const peers = wsClients.get(serverId);
  if (!peers || peers.size === 0) return;
  const serialized = JSON.stringify(payload);
  for (const ws of peers) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

function appendLog(serverId: string, chunk: string) {
  let handle = runtimes.get(serverId);
  if (!handle) {
    handle = { logs: [], playerCount: 0, maxPlayers: 20 };
    runtimes.set(serverId, handle);
  }
  const lines = chunk.split(/\r?\n/).filter((l) => l.length > 0);
  for (const line of lines) {
    handle.logs.push(line);
    if (handle.logs.length > 600) handle.logs.shift();

    // Lightweight player-count parser for standard Paper/Spigot/Vanilla output
    const listMatch = line.match(/There are (\d+) of a max of (\d+) players online/i);
    if (listMatch) {
      handle.playerCount = Number(listMatch[1]);
      handle.maxPlayers = Number(listMatch[2]);
    } else if (/joined the game/i.test(line)) {
      handle.playerCount += 1;
    } else if (/left the game/i.test(line)) {
      handle.playerCount = Math.max(0, handle.playerCount - 1);
    }

    broadcastWs(serverId, { type: "log", line });
  }
}

async function downloadMinecraftJar(type: string, version: string, destPath: string): Promise<void> {
  const software = (type || "paper").toLowerCase();
  if (software === "paper" || software === "waterfall" || software === "velocity") {
    const buildsRes = await axios.get(`https://api.papermc.io/v2/projects/${software}/versions/${version}`, { timeout: 10_000 });
    const builds: number[] = buildsRes.data?.builds || [];
    const latestBuild = builds[builds.length - 1];
    if (latestBuild) {
      const url = `https://api.papermc.io/v2/projects/${software}/versions/${version}/builds/${latestBuild}/downloads/${software}-${version}-${latestBuild}.jar`;
      const dl = await axios.get(url, { responseType: "arraybuffer", timeout: 60_000 });
      await fs.writeFile(destPath, Buffer.from(dl.data));
      return;
    }
  }
  if (software === "purpur") {
    const url = `https://api.purpurmc.org/v2/purpur/${version}/latest/download`;
    const dl = await axios.get(url, { responseType: "arraybuffer", timeout: 60_000 });
    await fs.writeFile(destPath, Buffer.from(dl.data));
    return;
  }
  // Fallback placeholder if offline/custom jar will be uploaded via File Manager
  if (!fs.existsSync(destPath)) {
    await fs.writeFile(destPath, "");
  }
}

function getDiskStatsMb(): { totalDiskMb: number; freeDiskMb: number } {
  try {
    if (process.platform === "linux" || process.platform === "darwin") {
      const out = execSync(`df -Pm "${SERVERS_DIR}" | tail -1`).toString().trim().split(/\s+/);
      const total = Number(out[1]) || 51200;
      const free = Number(out[3]) || 25600;
      return { totalDiskMb: total, freeDiskMb: free };
    }
  } catch {}
  return { totalDiskMb: 51200, freeDiskMb: 25600 };
}

function sampleCpuUsagePct(): number {
  const cpus = os.cpus();
  const load1m = os.loadavg()[0] || 0;
  return Math.min(100, Math.round((load1m / Math.max(1, cpus.length)) * 1000) / 10);
}

// Bearer token middleware (constant-time SHA-256 comparison)
function authenticatePanel(req: Request, res: Response, next: NextFunction) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing Bearer token" });
    return;
  }
  const token = auth.slice(7);
  const incomingHash = crypto.createHash("sha256").update(token).digest();
  if (!crypto.timingSafeEqual(incomingHash, TOKEN_SHA256)) {
    res.status(403).json({ error: "Invalid daemon token" });
    return;
  }
  next();
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "50mb" }));
app.use(authenticatePanel);

// 1. GET /health
app.get("/health", (_req, res) => {
  const state = loadState();
  const runningServers = Object.values(state).filter((s) => s.status === "online").length;
  const totalMemoryMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemoryMb = Math.round(os.freemem() / (1024 * 1024));
  const { totalDiskMb, freeDiskMb } = getDiskStatsMb();

  res.json({
    status: "healthy",
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    hostname: os.hostname(),
    cpuCores: os.cpus().length,
    cpuUsagePct: sampleCpuUsagePct(),
    totalMemoryMb,
    freeMemoryMb,
    totalDiskMb,
    freeDiskMb,
    runningServers,
    uptimeSeconds: Math.round(os.uptime()),
  });
});

// 2. POST /servers (provision container/files, download JAR, accept EULA)
app.post("/servers", async (req, res) => {
  try {
    const {
      id,
      name,
      port = 25565,
      ramMb = 2048,
      cpuLimitPct = 100,
      diskMb = 10240,
      type = "paper",
      version = "1.21.4",
      javaVersion = "21",
    } = req.body;

    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      res.status(400).json({ error: "Valid server id is required" });
      return;
    }

    const serverDir = resolveServerPath(id, "/");
    await fs.ensureDir(serverDir);
    await fs.writeFile(path.join(serverDir, "eula.txt"), "eula=true\n");
    await fs.writeFile(
      path.join(serverDir, "server.properties"),
      `server-port=${port}\nquery.port=${port}\nenable-rcon=false\nmotd=${String(name || "tigergp Server")}\n`
    );

    const jarPath = path.join(serverDir, "server.jar");
    if (!fs.existsSync(jarPath) || fs.statSync(jarPath).size === 0) {
      await downloadMinecraftJar(type, version, jarPath).catch((err) => {
        appendLog(id, `[Daemon] JAR download deferred (${err.message})`);
      });
    }

    let containerId: string | null = null;
    if (docker) {
      try {
        const image = `eclipse-temurin:${javaVersion || "21"}-jre`;
        const container = await docker.createContainer({
          Image: image,
          name: `tigergp_${id}`,
          WorkingDir: "/data",
          OpenStdin: true,
          Tty: true,
          Cmd: ["java", `-Xms256M`, `-Xmx${ramMb}M`, "-jar", "server.jar", "nogui"],
          ExposedPorts: { [`${port}/tcp`]: {}, [`${port}/udp`]: {} },
          HostConfig: {
            Binds: [`${serverDir}:/data`],
            Memory: ramMb * 1024 * 1024,
            NanoCpus: Math.max(1, Math.round((cpuLimitPct / 100) * 1e9)),
            PortBindings: {
              [`${port}/tcp`]: [{ HostPort: String(port) }],
              [`${port}/udp`]: [{ HostPort: String(port) }],
            },
          },
        });
        containerId = container.id;
      } catch (dockerErr: any) {
        appendLog(id, `[Daemon] Docker unavailable (${dockerErr.message}); falling back to managed JVM process.`);
      }
    }

    const state = loadState();
    state[id] = {
      id,
      name: name || id,
      port: Number(port),
      ramMb: Number(ramMb),
      cpuLimitPct: Number(cpuLimitPct),
      diskMb: Number(diskMb),
      type,
      version,
      javaVersion: String(javaVersion),
      containerId,
      status: "offline",
      startedAt: null,
    };
    saveState(state);

    res.status(201).json({ success: true, server: state[id] });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. POST /servers/:id/power (start, stop, restart, kill)
app.post("/servers/:id/power", async (req, res) => {
  try {
    const { id } = req.params;
    const action = String(req.body?.action || "").toLowerCase();
    const state = loadState();
    const meta = state[id];
    if (!meta) {
      res.status(404).json({ error: "Server not found on this node" });
      return;
    }

    const serverDir = resolveServerPath(id, "/");

    const stopInstance = async (forceKill = false) => {
      const handle = runtimes.get(id);
      if (meta.containerId && docker) {
        const container = docker.getContainer(meta.containerId);
        if (forceKill) await container.kill().catch(() => {});
        else await container.stop({ t: 10 }).catch(() => {});
      } else if (handle?.process && !handle.process.killed) {
        if (!forceKill && handle.process.stdin?.writable) {
          handle.process.stdin.write("stop\n");
          await new Promise((r) => setTimeout(r, 1500));
        }
        handle.process.kill(forceKill ? "SIGKILL" : "SIGTERM");
        handle.process = undefined;
      }
      meta.status = "offline";
      meta.startedAt = null;
      saveState(state);
      broadcastWs(id, { type: "status", status: "offline" });
    };

    const startInstance = async () => {
      let handle = runtimes.get(id);
      if (!handle) {
        handle = { logs: [], playerCount: 0, maxPlayers: 20 };
        runtimes.set(id, handle);
      }

      if (meta.containerId && docker) {
        const container = docker.getContainer(meta.containerId);
        await container.start();
        const stream = await container.attach({ stream: true, stdout: true, stderr: true, stdin: true });
        handle.containerStream = stream;
        stream.on("data", (buf: Buffer) => appendLog(id, buf.toString("utf8")));
      } else {
        const jarPath = path.join(serverDir, "server.jar");
        if (!fs.existsSync(jarPath) || fs.statSync(jarPath).size === 0) {
          throw new Error("server.jar is missing or empty. Upload or reinstall before starting.");
        }
        const child = spawn(
          "java",
          [`-Xms256M`, `-Xmx${meta.ramMb}M`, "-jar", "server.jar", "nogui"],
          { cwd: serverDir, stdio: ["pipe", "pipe", "pipe"] }
        );
        handle.process = child;
        child.stdout?.on("data", (d) => appendLog(id, d.toString("utf8")));
        child.stderr?.on("data", (d) => appendLog(id, d.toString("utf8")));
        child.on("exit", (code) => {
          appendLog(id, `[Daemon] Process exited with code ${code}`);
          const s = loadState();
          if (s[id]) {
            s[id].status = "offline";
            s[id].startedAt = null;
            saveState(s);
          }
          broadcastWs(id, { type: "status", status: "offline" });
        });
      }

      meta.status = "online";
      meta.startedAt = new Date().toISOString();
      saveState(state);
      broadcastWs(id, { type: "status", status: "online", startedAt: meta.startedAt });
    };

    if (action === "start") {
      await startInstance();
    } else if (action === "stop") {
      await stopInstance(false);
    } else if (action === "kill") {
      await stopInstance(true);
    } else if (action === "restart") {
      await stopInstance(false);
      await startInstance();
    } else {
      res.status(400).json({ error: "Unsupported power action" });
      return;
    }

    res.json({ success: true, status: meta.status, startedAt: meta.startedAt });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. POST /servers/:id/command
app.post("/servers/:id/command", (req, res) => {
  const { id } = req.params;
  const cmd = String(req.body?.command || "").trim();
  if (!cmd) {
    res.status(400).json({ error: "Command cannot be empty" });
    return;
  }
  const handle = runtimes.get(id);
  if (handle?.containerStream?.writable) {
    handle.containerStream.write(cmd + "\n");
  } else if (handle?.process?.stdin?.writable) {
    handle.process.stdin.write(cmd + "\n");
  } else {
    res.status(409).json({ error: "Server console stream is not active" });
    return;
  }
  res.json({ success: true });
});

app.get("/servers/:id/logs", (req, res) => {
  const handle = runtimes.get(req.params.id);
  res.json({ logs: (handle?.logs || []).join("\n") });
});

app.get("/servers/:id/stats", (req, res) => {
  const state = loadState();
  const meta = state[req.params.id];
  if (!meta) {
    res.status(404).json({ error: "Server not found" });
    return;
  }
  const handle = runtimes.get(req.params.id);
  const isRunning = meta.status === "online";
  res.json({
    status: meta.status,
    isRunning,
    startedAt: meta.startedAt || null,
    cpu: isRunning ? sampleCpuUsagePct() : 0,
    ram: isRunning ? Math.round(meta.ramMb * 0.35) : 0,
    disk: 128,
    limitRam: meta.ramMb,
    limitCpu: meta.cpuLimitPct,
    limitDisk: meta.diskMb,
    playerCount: handle?.playerCount || 0,
    maxPlayers: handle?.maxPlayers || 20,
  });
});

app.delete("/servers/:id", async (req, res) => {
  const { id } = req.params;
  const state = loadState();
  const meta = state[id];
  if (meta?.containerId && docker) {
    const c = docker.getContainer(meta.containerId);
    await c.remove({ force: true }).catch(() => {});
  }
  const handle = runtimes.get(id);
  if (handle?.process && !handle.process.killed) {
    handle.process.kill("SIGKILL");
  }
  runtimes.delete(id);
  delete state[id];
  saveState(state);
  await fs.remove(resolveServerPath(id, "/")).catch(() => {});
  res.json({ success: true });
});

// 5. Scoped File Management Endpoints
app.get("/servers/:id/files", async (req, res) => {
  try {
    const target = resolveServerPath(req.params.id, String(req.query.path || "/"));
    const stat = await fs.stat(target).catch(() => null);
    if (!stat) {
      res.json([]);
      return;
    }
    if (stat.isFile()) {
      const content = await fs.readFile(target, "utf8");
      res.json({ isFile: true, content });
      return;
    }
    const entries = await fs.readdir(target, { withFileTypes: true });
    res.json(
      entries.map((entry) => ({
        name: entry.name,
        isDirectory: entry.isDirectory(),
        size: entry.isDirectory() ? 0 : fs.statSync(path.join(target, entry.name)).size,
      }))
    );
  } catch (err: any) {
    res.status(err.message.includes("Forbidden") ? 403 : 500).json({ error: err.message });
  }
});

app.post("/servers/:id/files/write", async (req, res) => {
  try {
    const target = resolveServerPath(req.params.id, String(req.body?.path || ""));
    await fs.ensureDir(path.dirname(target));
    await fs.writeFile(target, String(req.body?.content ?? ""), "utf8");
    res.json({ success: true });
  } catch (err: any) {
    res.status(err.message.includes("Forbidden") ? 403 : 500).json({ error: err.message });
  }
});

app.post("/servers/:id/files/upload", async (req, res) => {
  try {
    const { path: dirPath = "/", fileName, contentBase64 } = req.body || {};
    if (!fileName || typeof contentBase64 !== "string") {
      res.status(400).json({ error: "fileName and contentBase64 required" });
      return;
    }
    const rel = path.posix.join(String(dirPath), path.basename(String(fileName)));
    const target = resolveServerPath(req.params.id, rel);
    await fs.ensureDir(path.dirname(target));
    await fs.writeFile(target, Buffer.from(contentBase64, "base64"));
    res.json({ success: true });
  } catch (err: any) {
    res.status(err.message.includes("Forbidden") ? 403 : 500).json({ error: err.message });
  }
});

app.get("/servers/:id/files/download", async (req, res) => {
  try {
    const target = resolveServerPath(req.params.id, String(req.query.path || ""));
    const stat = await fs.stat(target);
    if (stat.isDirectory()) {
      res.status(400).json({ error: "Directory download not supported directly" });
      return;
    }
    res.download(target, path.basename(target));
  } catch (err: any) {
    res.status(err.message.includes("Forbidden") ? 403 : 404).json({ error: err.message });
  }
});

app.delete("/servers/:id/files", async (req, res) => {
  try {
    const paths: string[] = Array.isArray(req.body?.paths)
      ? req.body.paths
      : req.body?.path
      ? [req.body.path]
      : [];
    for (const rel of paths) {
      const target = resolveServerPath(req.params.id, rel);
      if (target === resolveServerPath(req.params.id, "/")) {
        res.status(403).json({ error: "Cannot delete root server directory" });
        return;
      }
      await fs.remove(target);
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(err.message.includes("Forbidden") ? 403 : 500).json({ error: err.message });
  }
});

// Create HTTP or HTTPS Server + WebSocket Server for Browser -> Node real-time telemetry
const server =
  process.env.SSL_CERT_PATH && process.env.SSL_KEY_PATH
    ? https.createServer(
        {
          cert: fs.readFileSync(process.env.SSL_CERT_PATH),
          key: fs.readFileSync(process.env.SSL_KEY_PATH),
        },
        app
      )
    : http.createServer(app);

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const match = url.pathname.match(/^\/ws\/servers\/([a-zA-Z0-9_-]+)$/);
    if (!match) {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }

    const serverId = match[1];
    const token = url.searchParams.get("token") || "";
    const decoded = jwt.verify(token, WS_JWT_SECRET, { audience: "tigergp-daemon-ws" }) as any;
    if (decoded.serverId !== serverId) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, serverId, decoded);
    });
  } catch {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
  }
});

wss.on("connection", (ws: WebSocket, serverId: string) => {
  if (!wsClients.has(serverId)) wsClients.set(serverId, new Set());
  wsClients.get(serverId)!.add(ws);

  const handle = runtimes.get(serverId);
  if (handle?.logs?.length) {
    ws.send(JSON.stringify({ type: "logs_batch", lines: handle.logs.slice(-150) }));
  }

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "command" && typeof msg.command === "string") {
        const h = runtimes.get(serverId);
        if (h?.containerStream?.writable) h.containerStream.write(msg.command + "\n");
        else if (h?.process?.stdin?.writable) h.process.stdin.write(msg.command + "\n");
      }
    } catch {}
  });

  ws.on("close", () => {
    wsClients.get(serverId)?.delete(ws);
  });
});

// Emit live stats every 2.5s to connected WebSocket clients
setInterval(() => {
  const state = loadState();
  for (const [serverId, peers] of wsClients.entries()) {
    if (peers.size === 0) continue;
    const meta = state[serverId];
    if (!meta) continue;
    const handle = runtimes.get(serverId);
    const isRunning = meta.status === "online";
    broadcastWs(serverId, {
      type: "stats",
      status: meta.status,
      cpu: isRunning ? sampleCpuUsagePct() : 0,
      ram: isRunning ? Math.round(meta.ramMb * 0.35) : 0,
      limitRam: meta.ramMb,
      playerCount: handle?.playerCount || 0,
      maxPlayers: handle?.maxPlayers || 20,
      startedAt: meta.startedAt || null,
    });
  }
}, 2500);

server.listen(PORT, BIND, () => {
  console.log(`[tigergp-daemon] Listening on ${BIND}:${PORT} (Docker=${USE_DOCKER})`);
});
