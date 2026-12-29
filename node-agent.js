#!/usr/bin/env node
/**
 * TigerGP Standalone Multi-Node Worker Agent (Zero Dependencies)
 * Connects any external Linux/macOS/Windows server to a TigerGP Panel
 * using ONLY PANEL_URL and NODE_TOKEN.
 *
 * Works identically in both ESM ("type": "module") and CommonJS directories.
 *
 * Usage:
 *   node node-agent.js --panel https://panel.example.com --token tgnd_xxx
 *   PANEL_URL=https://panel.example.com NODE_TOKEN=tgnd_xxx node node-agent.js
 */

(async () => {
  const os = await import("node:os");
  const fs = await import("node:fs");
  const path = await import("node:path");
  const http = await import("node:http");
  const https = await import("node:https");

  const AGENT_VERSION = "1.0.0";
  const DEFAULT_HEARTBEAT_MS = 12000;
  const MIN_HEARTBEAT_MS = 5000;
  const MAX_HEARTBEAT_MS = 25000;

  function loadDotEnv() {
    const envFiles = [
      path.join(process.cwd(), ".env.agent"),
      path.join(process.cwd(), ".env"),
    ];
    for (const file of envFiles) {
      try {
        if (!fs.existsSync(file)) continue;
        const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith("#")) continue;
          const eq = line.indexOf("=");
          if (eq <= 0) continue;
          const key = line.slice(0, eq).trim();
          let val = line.slice(eq + 1).trim();
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }
          if (!(key in process.env)) {
            process.env[key] = val;
          }
        }
      } catch {
        // ignore unreadable .env
      }
    }
  }

  function parseArgs(argv) {
    const result = {};
    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if ((arg === "--panel" || arg === "-p") && argv[i + 1]) {
        result.panel = argv[++i];
      } else if (arg.startsWith("--panel=")) {
        result.panel = arg.slice(8);
      } else if ((arg === "--token" || arg === "-t") && argv[i + 1]) {
        result.token = argv[++i];
      } else if (arg.startsWith("--token=")) {
        result.token = arg.slice(8);
      } else if ((arg === "--interval" || arg === "-i") && argv[i + 1]) {
        result.interval = Number(argv[++i]);
      } else if (arg.startsWith("--interval=")) {
        result.interval = Number(arg.slice(11));
      } else if (arg === "--http-only") {
        result.httpOnly = true;
      } else if (arg === "--help" || arg === "-h") {
        result.help = true;
      }
    }
    return result;
  }

  loadDotEnv();
  const cli = parseArgs(process.argv.slice(2));

  if (cli.help) {
    console.log(
      [
        "TigerGP Multi-Node Agent",
        "",
        "Usage:",
        "  node node-agent.js --panel <PANEL_URL> --token <NODE_TOKEN> [--interval 12] [--http-only]",
        "",
        "Environment variables:",
        "  PANEL_URL   Panel base URL (e.g. https://panel.example.com)",
        "  NODE_TOKEN  Unique token generated for this node in TigerGP",
      ].join("\n")
    );
    process.exit(0);
  }

  const rawPanelUrl = String(cli.panel || process.env.PANEL_URL || "").trim().replace(/\/+$/, "");
  const nodeToken = String(cli.token || process.env.NODE_TOKEN || process.env.DAEMON_TOKEN || "").trim();
  const requestedMs = Number(cli.interval ? cli.interval * 1000 : process.env.HEARTBEAT_INTERVAL_MS || DEFAULT_HEARTBEAT_MS);
  const heartbeatIntervalMs = Number.isFinite(requestedMs)
    ? Math.min(MAX_HEARTBEAT_MS, Math.max(MIN_HEARTBEAT_MS, Math.round(requestedMs)))
    : DEFAULT_HEARTBEAT_MS;

  if (!rawPanelUrl || !/^https?:\/\/.+/i.test(rawPanelUrl)) {
    console.error("[tigergp-agent] Missing or invalid PANEL_URL. Pass --panel https://your-panel.com or set PANEL_URL.");
    process.exit(1);
  }
  if (!nodeToken) {
    console.error("[tigergp-agent] Missing NODE_TOKEN. Pass --token YOUR_TOKEN or set NODE_TOKEN.");
    process.exit(1);
  }

  const panelUrl = new URL(rawPanelUrl);
  let activeBaseUrl = `${panelUrl.origin}${panelUrl.pathname.replace(/\/+$/, "")}`;

  function buildEndpoints(base) {
    const u = new URL(base);
    const cleanPath = u.pathname.replace(/\/+$/, "");
    const wsProto = u.protocol === "https:" ? "wss:" : "ws:";
    return {
      origin: u.origin,
      wsEndpoint: `${wsProto}//${u.host}${cleanPath}/ws/node-agent?token=${encodeURIComponent(nodeToken)}`,
      httpHeartbeatUrl: `${u.origin}${cleanPath}/api/nodes/heartbeat`,
      httpDisconnectUrl: `${u.origin}${cleanPath}/api/nodes/agent/disconnect`,
    };
  }

  function snapshotCpuTimes() {
    const cpus = os.cpus() || [];
    let idle = 0;
    let total = 0;
    for (const cpu of cpus) {
      const t = cpu.times;
      idle += t.idle;
      total += t.user + t.nice + t.sys + t.irq + t.idle;
    }
    return { idle, total, cores: cpus.length || 1 };
  }

  function measureCpuUsagePct() {
    return new Promise((resolve) => {
      const start = snapshotCpuTimes();
      setTimeout(() => {
        const end = snapshotCpuTimes();
        const idleDiff = end.idle - start.idle;
        const totalDiff = end.total - start.total;
        if (totalDiff <= 0) {
          const loadPct = Math.min(100, Math.round((os.loadavg()[0] / start.cores) * 1000) / 10);
          return resolve(loadPct);
        }
        const usage = Math.max(0, Math.min(100, ((totalDiff - idleDiff) / totalDiff) * 100));
        resolve(Math.round(usage * 10) / 10);
      }, 250);
    });
  }

  function getPrimaryLocalIp() {
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net && net.family === "IPv4" && !net.internal) {
          return net.address;
        }
      }
    }
    return undefined;
  }

  async function collectTelemetry(mode) {
    const cpuUsagePct = await measureCpuUsagePct();
    const totalMemMb = Math.max(128, Math.round(os.totalmem() / (1024 * 1024)));
    const freeMemMb = Math.max(0, Math.round(os.freemem() / (1024 * 1024)));
    return {
      total_memory_mb: totalMemMb,
      free_memory_mb: freeMemMb,
      total_cpu_cores: Math.max(1, (os.cpus() || []).length),
      cpu_usage_pct: cpuUsagePct,
      uptime_sec: Math.floor(os.uptime()),
      hostname: os.hostname(),
      os_info: `${os.type()} ${os.release()} (${os.arch()})`,
      agent_version: AGENT_VERSION,
      connection_mode: mode,
      reported_ip: getPrimaryLocalIp(),
    };
  }

  function postJson(targetUrl, bodyObj, redirectsLeft = 3) {
    return new Promise((resolve, reject) => {
      const parsed = new URL(targetUrl);
      const client = parsed.protocol === "https:" ? https : http;
      const payload = JSON.stringify(bodyObj || {});
      const req = client.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
          path: parsed.pathname + parsed.search,
          method: "POST",
          timeout: 10000,
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(payload),
            Authorization: `Bearer ${nodeToken}`,
            "User-Agent": `tigergp-agent/${AGENT_VERSION}`,
          },
        },
        (res) => {
          let data = "";
          res.on("data", (chunk) => {
            data += chunk;
          });
          res.on("end", () => {
            const status = res.statusCode || 0;
            if ((status === 301 || status === 302 || status === 307 || status === 308) && res.headers.location && redirectsLeft > 0) {
              try {
                const redirected = new URL(res.headers.location, parsed);
                const newBase = redirected.origin + redirected.pathname.replace(/\/api\/nodes\/(heartbeat|agent\/disconnect)$/, "");
                activeBaseUrl = newBase.replace(/\/+$/, "");
                postJson(redirected.toString(), bodyObj, redirectsLeft - 1).then(resolve, reject);
                return;
              } catch {
                // fall through to error
              }
            }
            let json = null;
            try {
              json = JSON.parse(data);
            } catch {
              // ignore non-json
            }
            if (status >= 200 && status < 300) {
              resolve(json || { success: true });
            } else {
              const err = new Error((json && json.error) || `HTTP ${status}`);
              err.statusCode = status;
              reject(err);
            }
          });
        }
      );
      req.on("timeout", () => {
        req.destroy(new Error("HTTP request timeout"));
      });
      req.on("error", reject);
      req.write(payload);
      req.end();
    });
  }

  let shuttingDown = false;
  let activeWs = null;
  let heartbeatTimer = null;
  let reconnectTimer = null;
  let reconnectAttempt = 0;

  function clearTimers() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  async function sendHttpHeartbeat() {
    const stats = await collectTelemetry("http");
    const { httpHeartbeatUrl } = buildEndpoints(activeBaseUrl);
    const res = await postJson(httpHeartbeatUrl, stats);
    reconnectAttempt = 0;
    return res;
  }

  function startHttpFallbackLoop(reason) {
    if (shuttingDown) return;
    clearTimers();
    const { httpHeartbeatUrl } = buildEndpoints(activeBaseUrl);
    console.log(`[tigergp-agent] Active HTTP heartbeat mode (${reason}) every ${Math.round(heartbeatIntervalMs / 1000)}s -> ${httpHeartbeatUrl}`);

    const tick = async () => {
      if (shuttingDown) return;
      try {
        const res = await sendHttpHeartbeat();
        if (res && res.nodeId) {
          // keep quiet on steady ticks after first success
        }
      } catch (err) {
        console.error(`[tigergp-agent] Heartbeat failed: ${err.message}`);
        if (err.statusCode === 401) {
          console.error("[tigergp-agent] Panel rejected NODE_TOKEN (401 Unauthorized). Regenerate token in Panel -> Nodes -> Setup Token.");
        }
      }
    };

    void tick();
    heartbeatTimer = setInterval(() => void tick(), heartbeatIntervalMs);

    if (!cli.httpOnly && typeof globalThis.WebSocket === "function") {
      reconnectTimer = setTimeout(() => {
        if (!shuttingDown) {
          connectWebSocket();
        }
      }, 60000);
    }
  }

  function scheduleWsReconnect() {
    if (shuttingDown) return;
    clearTimers();
    reconnectAttempt += 1;
    // Fail fast to HTTP heartbeat so the node stays online immediately even when proxies block WebSockets
    startHttpFallbackLoop("WebSocket unavailable or closed; keeping node online via HTTP heartbeat");
  }

  function connectWebSocket() {
    if (shuttingDown) return;
    if (cli.httpOnly || typeof globalThis.WebSocket !== "function") {
      startHttpFallbackLoop(cli.httpOnly ? "--http-only flag" : `Node ${process.version} without native WebSocket`);
      return;
    }

    clearTimers();
    const { origin, wsEndpoint } = buildEndpoints(activeBaseUrl);
    console.log(`[tigergp-agent] Connecting WebSocket -> ${origin} ...`);

    let ws;
    try {
      ws = new globalThis.WebSocket(wsEndpoint);
    } catch (err) {
      console.error(`[tigergp-agent] WebSocket init error: ${err.message}`);
      scheduleWsReconnect();
      return;
    }
    activeWs = ws;

    ws.addEventListener("open", async () => {
      if (shuttingDown) return;
      reconnectAttempt = 0;
      console.log(`[tigergp-agent] Connected via WebSocket! Heartbeat interval: ${Math.round(heartbeatIntervalMs / 1000)}s`);

      const push = async () => {
        if (shuttingDown || ws.readyState !== 1) return;
        try {
          const stats = await collectTelemetry("websocket");
          ws.send(JSON.stringify({ type: "heartbeat", payload: stats }));
        } catch (err) {
          console.error(`[tigergp-agent] Telemetry send failed: ${err.message}`);
        }
      };

      await push();
      heartbeatTimer = setInterval(() => void push(), heartbeatIntervalMs);
    });

    ws.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(String(event.data || "{}"));
        if (msg.type === "welcome") {
          console.log(`[tigergp-agent] Authenticated as node '${msg.nodeName}' (${msg.nodeId}) -> ONLINE`);
        }
      } catch {
        // ignore malformed message
      }
    });

    ws.addEventListener("close", (event) => {
      if (activeWs === ws) activeWs = null;
      if (shuttingDown) return;
      console.warn(`[tigergp-agent] WebSocket disconnected (code ${event.code || 1006}${event.reason ? `: ${event.reason}` : ""}).`);
      scheduleWsReconnect();
    });

    ws.addEventListener("error", (err) => {
      const msg = (err && err.message) || "WebSocket handshake error";
      console.warn(`[tigergp-agent] WebSocket error: ${msg}`);
    });
  }

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[tigergp-agent] Received ${signal}. Marking node offline...`);
    clearTimers();

    if (activeWs && activeWs.readyState === 1) {
      try {
        activeWs.send(JSON.stringify({ type: "offline" }));
        activeWs.close(1000, "Agent stopping");
      } catch {
        // ignore
      }
    }

    try {
      const { httpDisconnectUrl } = buildEndpoints(activeBaseUrl);
      await postJson(httpDisconnectUrl, { reason: signal });
    } catch {
      // best effort
    }
    process.exit(0);
  }

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  console.log(`[tigergp-agent] v${AGENT_VERSION} starting (host: ${os.hostname()}, cores: ${os.cpus().length}, RAM: ${Math.round(os.totalmem() / 1048576)} MB)`);
  // Perform immediate HTTP check-in first (also follows any http -> https redirect) so the node is ONLINE immediately
  try {
    const checkIn = await sendHttpHeartbeat();
    console.log(`[tigergp-agent] Initial check-in succeeded -> node '${checkIn.name || checkIn.nodeId || "remote"}' is ONLINE`);
  } catch (err) {
    console.warn(`[tigergp-agent] Initial HTTP check-in warning: ${err.message}`);
    if (err.statusCode === 401) {
      console.error("[tigergp-agent] Invalid NODE_TOKEN (401). Copy a fresh token from Panel -> Nodes -> Setup Token.");
    }
  }
  connectWebSocket();
})();
