import { spawn, ChildProcess, execFileSync } from "child_process";
import {
  buildPinggySshArgs,
  normalizePinggyProtocol,
  normalizePinggyRegion,
  normalizePinggyTier,
  parsePinggyOutput,
  resolvePinggyHost,
  stripAnsi,
  validatePinggyPort,
  type PinggyProtocol,
  type PinggyRegion,
  type PinggyTier,
} from "../../utils/pinggy.js";
import { readJSON, writeJSON } from "./db.js";

export type PinggyState = "stopped" | "starting" | "running" | "error";

export interface PinggyTunnelInfo {
  serverId: string;
  status: PinggyState;
  tier: PinggyTier;
  protocol: PinggyProtocol;
  region: PinggyRegion;
  localPort: number | null;
  publicUrl: string | null;
  connectAddress: string | null;
  host: string | null;
  port: number | null;
  urls: string[];
  startedAt: string | null;
  error: string | null;
  logs: string;
  sshAvailable: boolean;
  hasEnvToken: boolean;
  usingToken: boolean;
}

interface ActiveTunnel {
  proc: ChildProcess;
  tier: PinggyTier;
  protocol: PinggyProtocol;
  region: PinggyRegion;
  localPort: number;
  status: PinggyState;
  publicUrl: string | null;
  connectAddress: string | null;
  host: string | null;
  port: number | null;
  urls: string[];
  startedAt: string;
  error: string | null;
  logLines: string[];
  rawBuffer: string;
  usingToken: boolean;
}

const activeTunnels = new Map<string, ActiveTunnel>();
const MAX_LOG_LINES = 180;

let cachedSshAvailable: boolean | null = null;

export function isSshAvailable(): boolean {
  if (cachedSshAvailable !== null) return cachedSshAvailable;
  try {
    execFileSync("which", ["ssh"], { stdio: "ignore" });
    cachedSshAvailable = true;
  } catch {
    cachedSshAvailable = false;
  }
  return cachedSshAvailable;
}

function appendLog(tunnel: ActiveTunnel, chunk: string) {
  const clean = stripAnsi(chunk);
  if (!clean) return;
  tunnel.rawBuffer = (tunnel.rawBuffer + clean).slice(-12000);

  const lines = clean.split("\n").map((l) => l.trimEnd()).filter((l) => l.length > 0);
  if (lines.length) {
    tunnel.logLines.push(...lines);
    if (tunnel.logLines.length > MAX_LOG_LINES) {
      tunnel.logLines = tunnel.logLines.slice(-MAX_LOG_LINES);
    }
  }

  const parsed = parsePinggyOutput(tunnel.rawBuffer);
  if (parsed.publicUrl) {
    tunnel.publicUrl = parsed.publicUrl;
    tunnel.connectAddress = parsed.connectAddress;
    tunnel.host = parsed.host;
    tunnel.port = parsed.port;
    tunnel.urls = parsed.urls;
    tunnel.status = "running";
    tunnel.error = null;
  }
}

async function loadSavedConfig(
  serverId: string
): Promise<{ tier: PinggyTier; protocol: PinggyProtocol; region: PinggyRegion }> {
  try {
    const store = (await readJSON("pinggy.json")) || {};
    const cfg = store[serverId];
    if (cfg && typeof cfg === "object") {
      return {
        tier: normalizePinggyTier(cfg.tier, false),
        protocol: normalizePinggyProtocol(cfg.protocol),
        region: normalizePinggyRegion(cfg.region),
      };
    }
  } catch {
    // ignore missing config
  }
  return { tier: "free", protocol: "tcp", region: "a" };
}

async function saveConfig(serverId: string, tier: PinggyTier, protocol: PinggyProtocol, region: PinggyRegion) {
  try {
    const store = (await readJSON("pinggy.json")) || {};
    store[serverId] = { tier, protocol, region, updatedAt: new Date().toISOString() };
    await writeJSON("pinggy.json", store);
  } catch {
    // ignore persistence failure
  }
}

export async function getPinggyStatus(serverId: string, defaultPort?: number): Promise<PinggyTunnelInfo> {
  const tunnel = activeTunnels.get(serverId);
  const sshAvailable = isSshAvailable();
  const hasEnvToken = Boolean(process.env.PINGGY_TOKEN && process.env.PINGGY_TOKEN.trim());

  if (!tunnel) {
    const saved = await loadSavedConfig(serverId);
    return {
      serverId,
      status: "stopped",
      tier: saved.tier,
      protocol: saved.protocol,
      region: saved.region,
      localPort: defaultPort ?? null,
      publicUrl: null,
      connectAddress: null,
      host: null,
      port: null,
      urls: [],
      startedAt: null,
      error: null,
      logs: "",
      sshAvailable,
      hasEnvToken,
      usingToken: false,
    };
  }

  return {
    serverId,
    status: tunnel.status,
    tier: tunnel.tier,
    protocol: tunnel.protocol,
    region: tunnel.region,
    localPort: tunnel.localPort,
    publicUrl: tunnel.publicUrl,
    connectAddress: tunnel.connectAddress,
    host: tunnel.host,
    port: tunnel.port,
    urls: tunnel.urls,
    startedAt: tunnel.startedAt,
    error: tunnel.error,
    logs: tunnel.logLines.join("\n"),
    sshAvailable,
    hasEnvToken,
    usingToken: tunnel.usingToken,
  };
}

export async function startPinggyTunnel(
  serverId: string,
  options: {
    localPort: number;
    protocol?: string;
    region?: string;
    tier?: string;
    token?: string;
  }
): Promise<PinggyTunnelInfo> {
  if (!isSshAvailable()) {
    throw new Error("OpenSSH client ('ssh') is not installed on this host. Install openssh-client to use Pinggy tunnels.");
  }

  const localPort = validatePinggyPort(options.localPort);
  const protocol = normalizePinggyProtocol(options.protocol);
  const region = normalizePinggyRegion(options.region);
  const userToken = options.token && options.token.trim() ? options.token.trim() : "";
  const tier = normalizePinggyTier(options.tier, Boolean(userToken));
  const envToken = process.env.PINGGY_TOKEN ? process.env.PINGGY_TOKEN.trim() : "";

  // Free mode never requires or passes a token; Pro mode treats token as optional (UI token -> env PINGGY_TOKEN -> tokenless)
  const effectiveToken = tier === "free" ? "" : userToken || envToken;

  await stopPinggyTunnel(serverId);
  await saveConfig(serverId, tier, protocol, region);

  const args = buildPinggySshArgs({ localPort, protocol, region, tier, token: effectiveToken });
  const targetHost = resolvePinggyHost(region, tier);

  const proc = spawn("ssh", args, {
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const modeLabel =
    tier === "free"
      ? "FREE (no token required)"
      : effectiveToken
      ? "PRO (with Pro token)"
      : "PRO (tokenless / optional token omitted)";

  const tunnel: ActiveTunnel = {
    proc,
    tier,
    protocol,
    region,
    localPort,
    status: "starting",
    publicUrl: null,
    connectAddress: null,
    host: null,
    port: null,
    urls: [],
    startedAt: new Date().toISOString(),
    error: null,
    logLines: [
      `[tigergp] Starting Pinggy ${modeLabel} ${protocol.toUpperCase()} tunnel for local port ${localPort} (${targetHost})...`,
    ],
    rawBuffer: "",
    usingToken: Boolean(effectiveToken),
  };

  activeTunnels.set(serverId, tunnel);

  proc.stdout?.on("data", (data: Buffer) => {
    appendLog(tunnel, data.toString("utf8"));
  });

  proc.stderr?.on("data", (data: Buffer) => {
    appendLog(tunnel, data.toString("utf8"));
  });

  proc.on("error", (err) => {
    tunnel.status = "error";
    tunnel.error = `Failed to launch SSH tunnel: ${err.message}`;
    appendLog(tunnel, `[tigergp] Error: ${err.message}`);
  });

  proc.on("close", (code, signal) => {
    const current = activeTunnels.get(serverId);
    if (current && current.proc === proc) {
      if (current.status === "starting" || current.status === "running") {
        if (signal === "SIGTERM" || signal === "SIGKILL" || code === 0) {
          current.status = "stopped";
          appendLog(current, "[tigergp] Pinggy tunnel stopped.");
        } else {
          current.status = "error";
          current.error = `Pinggy tunnel exited (code ${code ?? "unknown"}). Check outbound port 443 connectivity or token.`;
          appendLog(current, `[tigergp] ${current.error}`);
        }
      }
    }
  });

  // Wait briefly so fast errors or endpoints surface immediately
  await new Promise((resolve) => setTimeout(resolve, 600));
  return getPinggyStatus(serverId, localPort);
}

export async function stopPinggyTunnel(serverId: string): Promise<void> {
  const existing = activeTunnels.get(serverId);
  if (!existing) return;

  activeTunnels.delete(serverId);
  existing.status = "stopped";
  try {
    if (!existing.proc.killed) {
      existing.proc.kill("SIGTERM");
    }
  } catch {
    // ignore
  }
}

export function shutdownAllPinggyTunnels() {
  for (const [, tunnel] of activeTunnels.entries()) {
    try {
      if (!tunnel.proc.killed) {
        tunnel.proc.kill("SIGTERM");
      }
    } catch {
      // ignore
    }
  }
  activeTunnels.clear();
}

process.once("SIGINT", shutdownAllPinggyTunnels);
process.once("SIGTERM", shutdownAllPinggyTunnels);
