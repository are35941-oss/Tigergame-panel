export type PinggyProtocol = "tcp" | "http" | "udp";
export type PinggyRegion = "a" | "us" | "eu" | "ap" | "au" | "sa";
export type PinggyTier = "free" | "pro";

export interface PinggyOptions {
  localPort: number;
  protocol?: PinggyProtocol;
  region?: PinggyRegion;
  tier?: PinggyTier;
  token?: string;
}

export interface ParsedPinggyEndpoint {
  urls: string[];
  publicUrl: string | null;
  connectAddress: string | null;
  host: string | null;
  port: number | null;
  protocol: PinggyProtocol | null;
}

export const PINGGY_TIERS: ReadonlyArray<{
  id: PinggyTier;
  label: string;
  badge: string;
  description: string;
  host: string;
}> = [
  {
    id: "free",
    label: "Free Tunnel",
    badge: "No Token Required",
    description: "Instant public address with zero signup or API token (60-min session).",
    host: "free.pinggy.io",
  },
  {
    id: "pro",
    label: "Pro Tunnel",
    badge: "Pro Token Optional",
    description: "Uses pro.pinggy.io for persistent domains/ports when a Pro token is provided or configured.",
    host: "pro.pinggy.io",
  },
];

export const PINGGY_REGIONS: ReadonlyArray<{ id: PinggyRegion; label: string; host: string }> = [
  { id: "a", label: "Auto (Global)", host: "a.pinggy.io" },
  { id: "us", label: "United States", host: "us.pinggy.io" },
  { id: "eu", label: "Europe", host: "eu.pinggy.io" },
  { id: "ap", label: "Asia Pacific", host: "ap.pinggy.io" },
  { id: "au", label: "Australia", host: "au.pinggy.io" },
  { id: "sa", label: "South America", host: "sa.pinggy.io" },
];

export const PINGGY_PROTOCOLS: ReadonlyArray<{ id: PinggyProtocol; label: string; description: string }> = [
  { id: "tcp", label: "TCP (Minecraft Java)", description: "Best for Java Edition servers (default 25565)" },
  { id: "udp", label: "UDP (Bedrock / Voice)", description: "For Bedrock Edition or Simple Voice Chat" },
  { id: "http", label: "HTTP/HTTPS (Web)", description: "For BlueMap, Dynmap, or web services" },
];

const ANSI_REGEX = /\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\r/g;
const ALLOWED_TOKEN_REGEX = /^[a-zA-Z0-9._+-]{1,128}$/;

export function stripAnsi(text: string): string {
  return text.replace(ANSI_REGEX, "");
}

export function sanitizePinggyToken(token?: string): string {
  if (!token) return "";
  const trimmed = token.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("-") || !ALLOWED_TOKEN_REGEX.test(trimmed)) {
    throw new Error("Invalid Pinggy token format. Only letters, numbers, '.', '_', '+', and '-' are allowed.");
  }
  return trimmed;
}

export function validatePinggyPort(port: number): number {
  const num = Number(port);
  if (!Number.isInteger(num) || num < 1 || num > 65535) {
    throw new Error(`Invalid tunnel port '${port}'. Must be an integer between 1 and 65535.`);
  }
  return num;
}

export function normalizePinggyProtocol(protocol?: string): PinggyProtocol {
  const p = String(protocol || "tcp").toLowerCase();
  if (p === "tcp" || p === "http" || p === "udp") return p;
  throw new Error(`Unsupported Pinggy protocol '${protocol}'. Expected tcp, http, or udp.`);
}

export function normalizePinggyRegion(region?: string): PinggyRegion {
  const r = String(region || "a").toLowerCase();
  if (PINGGY_REGIONS.some((item) => item.id === r)) {
    return r as PinggyRegion;
  }
  return "a";
}

export function normalizePinggyTier(tier?: string, hasToken = false): PinggyTier {
  const t = String(tier || "").toLowerCase().trim();
  if (t === "free" || t === "pro") return t;
  return hasToken ? "pro" : "free";
}

export function resolvePinggyHost(region: PinggyRegion, tier: PinggyTier): string {
  if (region === "a") {
    return tier === "pro" ? "pro.pinggy.io" : "free.pinggy.io";
  }
  return PINGGY_REGIONS.find((r) => r.id === region)?.host || "free.pinggy.io";
}

export function buildPinggySshArgs(opts: PinggyOptions): string[] {
  const port = validatePinggyPort(opts.localPort);
  const protocol = normalizePinggyProtocol(opts.protocol);
  const region = normalizePinggyRegion(opts.region);
  const rawToken = sanitizePinggyToken(opts.token);
  const tier = normalizePinggyTier(opts.tier, Boolean(rawToken));
  // In explicit free mode, no token is required or sent
  const effectiveToken = tier === "free" ? "" : rawToken;

  const regionHost = resolvePinggyHost(region, tier);
  const sshUser = effectiveToken
    ? protocol === "http"
      ? effectiveToken
      : `${effectiveToken}+${protocol}`
    : protocol;

  return [
    "-p",
    "443",
    "-o",
    "StrictHostKeyChecking=no",
    "-o",
    "UserKnownHostsFile=/dev/null",
    "-o",
    "ServerAliveInterval=30",
    "-o",
    "ServerAliveCountMax=3",
    "-o",
    "ExitOnForwardFailure=yes",
    "-o",
    "ConnectTimeout=15",
    "-T",
    `-R0:127.0.0.1:${port}`,
    `${sshUser}@${regionHost}`,
  ];
}

export function getPinggyCommandPreview(opts: {
  localPort: number;
  protocol?: PinggyProtocol;
  region?: PinggyRegion;
  tier?: PinggyTier;
  hasToken?: boolean;
}): string {
  const port = Number.isInteger(opts.localPort) && opts.localPort >= 1 && opts.localPort <= 65535 ? opts.localPort : 25565;
  const protocol = normalizePinggyProtocol(opts.protocol);
  const region = normalizePinggyRegion(opts.region);
  const tier = normalizePinggyTier(opts.tier, Boolean(opts.hasToken));
  const host = resolvePinggyHost(region, tier);
  const user =
    tier === "pro" && opts.hasToken
      ? protocol === "http"
        ? "<PRO_TOKEN>"
        : `<PRO_TOKEN>+${protocol}`
      : protocol;

  return `ssh -p 443 -R0:127.0.0.1:${port} ${user}@${host}`;
}

export function parsePinggyOutput(raw: string): ParsedPinggyEndpoint {
  const cleaned = stripAnsi(raw || "");
  const matches = cleaned.match(/(?:tcp|udp|https?):\/\/[a-zA-Z0-9.-]+(?::\d+)?/g) || [];

  // Deduplicate while keeping order, ignore pinggy dashboard / docs URLs
  const filtered: string[] = [];
  for (const url of matches) {
    const lower = url.toLowerCase();
    if (
      lower.includes("dashboard.pinggy.io") ||
      lower.includes("pinggy.io/docs") ||
      lower.includes("pinggy.io/quickstart")
    ) {
      continue;
    }
    if (!filtered.includes(url)) {
      filtered.push(url);
    }
  }

  // Prefer tcp/udp, then https, then http
  const preferred =
    filtered.find((u) => u.startsWith("tcp://")) ||
    filtered.find((u) => u.startsWith("udp://")) ||
    filtered.find((u) => u.startsWith("https://")) ||
    filtered.find((u) => u.startsWith("http://")) ||
    null;

  if (!preferred) {
    return {
      urls: filtered,
      publicUrl: null,
      connectAddress: null,
      host: null,
      port: null,
      protocol: null,
    };
  }

  try {
    const parsed = new URL(preferred);
    const scheme = parsed.protocol.replace(":", "").toLowerCase();
    const protocol: PinggyProtocol =
      scheme === "tcp" ? "tcp" : scheme === "udp" ? "udp" : "http";
    const portNum = parsed.port
      ? Number(parsed.port)
      : scheme === "https"
      ? 443
      : scheme === "http"
      ? 80
      : null;

    const connectAddress =
      protocol === "http"
        ? preferred
        : portNum
        ? `${parsed.hostname}:${portNum}`
        : parsed.hostname;

    return {
      urls: filtered,
      publicUrl: preferred,
      connectAddress,
      host: parsed.hostname,
      port: portNum,
      protocol,
    };
  } catch {
    return {
      urls: filtered,
      publicUrl: preferred,
      connectAddress: preferred,
      host: null,
      port: null,
      protocol: null,
    };
  }
}
