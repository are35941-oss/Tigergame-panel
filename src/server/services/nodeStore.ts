import crypto from "crypto";
import os from "os";
import { readJSON, writeJSON } from "./db.js";
import {
  evaluateNodeHealthStatus,
  expandPortRange,
  NodeAllocation,
  NodeConnectionMode,
  NodeRecord,
  NodeStatus,
} from "../../utils/nodeScheduler.js";
import {
  buildSafeDaemonBaseUrl,
  decryptNodeToken,
  encryptNodeToken,
  generateDaemonToken,
  sha256Hex,
} from "../utils/secrets.js";

const NODES_FILE = "nodes.json";
const ALLOCATIONS_FILE = "node_allocations.json";

export interface PublicNodeDTO {
  id: string;
  name: string;
  fqdn_or_ip: string;
  ip: string;
  hostname: string;
  daemon_port: number;
  apiPort: number;
  use_ssl: boolean;
  ssl: boolean;
  total_memory_mb: number;
  memory: number;
  total_disk_mb: number;
  disk: number;
  total_cpu_cores: number;
  free_memory_mb?: number;
  free_disk_mb?: number;
  cpu_usage_pct?: number;
  uptime_sec?: number;
  node_hostname?: string;
  agent_version?: string;
  connection_mode?: NodeConnectionMode;
  os_info?: string;
  location: string;
  status: NodeStatus;
  last_heartbeat_at: string | null;
  isLocal: boolean;
  createdAt?: string;
  allocationCount: number;
  freeAllocationCount: number;
}

function getLocalNodeTemplate(): NodeRecord {
  const totalMemMb = Math.max(1024, Math.round(os.totalmem() / (1024 * 1024)));
  const freeMemMb = Math.max(256, Math.round(os.freemem() / (1024 * 1024)));
  const cpuCores = Math.max(1, os.cpus().length);
  return {
    id: "local",
    name: "Built-in Controller Node (Local)",
    fqdn_or_ip: "127.0.0.1",
    daemon_port: Number(process.env.PORT || 3000),
    use_ssl: false,
    total_memory_mb: totalMemMb,
    total_disk_mb: 51200,
    total_cpu_cores: cpuCores,
    free_memory_mb: freeMemMb,
    free_disk_mb: 40960,
    os_info: `${os.type()} ${os.release()} (${os.arch()})`,
    location: "Localhost",
    status: "online",
    last_heartbeat_at: new Date().toISOString(),
    isLocal: true,
  };
}

async function readStoredNodes(): Promise<NodeRecord[]> {
  let nodes: any[] = (await readJSON(NODES_FILE)) || [];
  if (!Array.isArray(nodes)) nodes = [];

  // Auto-migrate legacy wings_nodes.json entries once if present
  const legacyWings: any[] = (await readJSON("wings_nodes.json")) || [];
  if (Array.isArray(legacyWings) && legacyWings.length > 0) {
    let changed = false;
    for (const w of legacyWings) {
      if (!w || !w.id || nodes.some((n) => n.id === w.id)) continue;
      const rawToken = w.token ? String(w.token) : generateDaemonToken();
      nodes.push({
        id: w.id,
        name: w.name || "Migrated Node",
        fqdn_or_ip: w.hostname || w.ip || "127.0.0.1",
        daemon_port: Number(w.apiPort || 8080),
        use_ssl: Boolean(w.ssl),
        daemon_token_hash: sha256Hex(rawToken),
        daemon_token_enc: encryptNodeToken(rawToken),
        total_memory_mb: Number(w.memory || 8192),
        total_disk_mb: Number(w.disk || 50000),
        total_cpu_cores: Number(w.cpuCores || 4),
        location: w.location || "Default",
        status: "offline",
        last_heartbeat_at: null,
        createdAt: w.createdAt || new Date().toISOString(),
      });
      changed = true;
    }
    if (changed) {
      await writeJSON(NODES_FILE, nodes);
    }
  }

  return nodes;
}

export async function readAllAllocations(): Promise<NodeAllocation[]> {
  const list = await readJSON(ALLOCATIONS_FILE);
  return Array.isArray(list) ? list : [];
}

export async function writeAllAllocations(allocations: NodeAllocation[]): Promise<void> {
  await writeJSON(ALLOCATIONS_FILE, allocations);
}

export function toPublicNode(node: NodeRecord, allocations: NodeAllocation[] = []): PublicNodeDTO {
  const nodeAllocs = allocations.filter((a) => a.node_id === node.id);
  const freeAllocs = nodeAllocs.filter((a) => !a.server_id);
  return {
    id: node.id,
    name: node.name,
    fqdn_or_ip: node.fqdn_or_ip,
    ip: node.fqdn_or_ip,
    hostname: node.fqdn_or_ip,
    daemon_port: node.daemon_port,
    apiPort: node.daemon_port,
    use_ssl: Boolean(node.use_ssl),
    ssl: Boolean(node.use_ssl),
    total_memory_mb: node.total_memory_mb,
    memory: node.total_memory_mb,
    total_disk_mb: node.total_disk_mb,
    disk: node.total_disk_mb,
    total_cpu_cores: node.total_cpu_cores,
    free_memory_mb: node.free_memory_mb,
    free_disk_mb: node.free_disk_mb,
    cpu_usage_pct: node.cpu_usage_pct,
    uptime_sec: node.uptime_sec,
    node_hostname: node.hostname,
    agent_version: node.agent_version,
    connection_mode: node.connection_mode,
    os_info: node.os_info,
    location: node.location || "Default",
    status: evaluateNodeHealthStatus(node),
    last_heartbeat_at: node.last_heartbeat_at,
    isLocal: Boolean(node.isLocal),
    createdAt: node.createdAt,
    allocationCount: nodeAllocs.length,
    freeAllocationCount: freeAllocs.length,
  };
}

export async function listAllNodes(includeLocal = true): Promise<NodeRecord[]> {
  const stored = await readStoredNodes();
  const evaluated = stored.map((n) => ({
    ...n,
    status: evaluateNodeHealthStatus(n),
  }));
  return includeLocal ? [getLocalNodeTemplate(), ...evaluated] : evaluated;
}

export async function listPublicNodes(): Promise<PublicNodeDTO[]> {
  const [nodes, allocations] = await Promise.all([listAllNodes(true), readAllAllocations()]);
  return nodes.map((n) => toPublicNode(n, allocations));
}

export async function getNodeById(nodeId: string): Promise<NodeRecord | null> {
  if (!nodeId || nodeId === "local") return getLocalNodeTemplate();
  const stored = await readStoredNodes();
  const found = stored.find((n) => n.id === nodeId);
  if (!found) return null;
  return { ...found, status: evaluateNodeHealthStatus(found) };
}

export function resolveDaemonCredentials(node: NodeRecord): { baseUrl: string; token: string } {
  if (!node.daemon_token_enc) {
    throw new Error(`Node '${node.name}' does not have an encrypted daemon credential configured.`);
  }
  const token = decryptNodeToken(node.daemon_token_enc);
  const baseUrl = buildSafeDaemonBaseUrl(node.fqdn_or_ip, node.daemon_port, Boolean(node.use_ssl));
  return { baseUrl, token };
}

export async function createRemoteNode(input: {
  name: string;
  fqdn_or_ip?: string;
  daemon_port?: number;
  use_ssl?: boolean;
  total_memory_mb?: number;
  total_disk_mb?: number;
  total_cpu_cores?: number;
  location?: string;
  customToken?: string;
  defaultPortRangeStart?: number;
  defaultPortRangeEnd?: number;
}): Promise<{ node: PublicNodeDTO; setupToken: string; createdAllocations: NodeAllocation[] }> {
  const rawFqdn = String(input.fqdn_or_ip || "").trim();
  const isAutoHost = !rawFqdn || rawFqdn.toLowerCase() === "auto" || rawFqdn.toLowerCase() === "pending";
  const fqdn = isAutoHost ? "auto" : rawFqdn;
  const daemonPort = Number(input.daemon_port || 8080);
  const useSsl = Boolean(input.use_ssl);
  if (!isAutoHost) {
    buildSafeDaemonBaseUrl(fqdn, daemonPort, useSsl);
  }

  const rawToken = input.customToken?.trim() || generateDaemonToken();
  const node: NodeRecord = {
    id: crypto.randomUUID(),
    name: String(input.name || "Remote Node").trim(),
    fqdn_or_ip: fqdn,
    daemon_port: daemonPort,
    use_ssl: useSsl,
    daemon_token_hash: sha256Hex(rawToken),
    daemon_token_enc: encryptNodeToken(rawToken),
    total_memory_mb: Math.max(512, Number(input.total_memory_mb || 8192)),
    total_disk_mb: Math.max(1024, Number(input.total_disk_mb || 51200)),
    total_cpu_cores: Math.max(1, Number(input.total_cpu_cores || 4)),
    location: String(input.location || "Global").trim(),
    status: "offline",
    last_heartbeat_at: null,
    disconnected_at: null,
    createdAt: new Date().toISOString(),
  };

  const nodes = await readStoredNodes();
  nodes.push(node);
  await writeJSON(NODES_FILE, nodes);

  let createdAllocations: NodeAllocation[] = [];
  if (input.defaultPortRangeStart && input.defaultPortRangeEnd) {
    const res = await addNodeAllocations(
      node.id,
      isAutoHost ? "0.0.0.0" : fqdn,
      Number(input.defaultPortRangeStart),
      Number(input.defaultPortRangeEnd)
    );
    createdAllocations = res.created;
  }

  const allAllocations = await readAllAllocations();
  return {
    node: toPublicNode(node, allAllocations),
    setupToken: rawToken,
    createdAllocations,
  };
}

export async function updateRemoteNode(
  nodeId: string,
  updates: Partial<{
    name: string;
    fqdn_or_ip: string;
    daemon_port: number;
    use_ssl: boolean;
    total_memory_mb: number;
    total_disk_mb: number;
    total_cpu_cores: number;
    location: string;
    status: NodeStatus;
  }>
): Promise<PublicNodeDTO | null> {
  if (nodeId === "local") return null;
  const nodes = await readStoredNodes();
  const idx = nodes.findIndex((n) => n.id === nodeId);
  if (idx === -1) return null;

  const existing = nodes[idx];
  const rawNextFqdn = updates.fqdn_or_ip !== undefined ? updates.fqdn_or_ip.trim() : existing.fqdn_or_ip;
  const isAutoHost = !rawNextFqdn || rawNextFqdn.toLowerCase() === "auto" || rawNextFqdn.toLowerCase() === "pending";
  const nextFqdn = isAutoHost ? "auto" : rawNextFqdn;
  const nextPort = updates.daemon_port !== undefined ? Number(updates.daemon_port) : existing.daemon_port;
  const nextSsl = updates.use_ssl !== undefined ? Boolean(updates.use_ssl) : Boolean(existing.use_ssl);
  if (!isAutoHost) {
    buildSafeDaemonBaseUrl(nextFqdn, nextPort, nextSsl);
  }

  const updated: NodeRecord = {
    ...existing,
    name: updates.name !== undefined ? updates.name.trim() : existing.name,
    fqdn_or_ip: nextFqdn,
    daemon_port: nextPort,
    use_ssl: nextSsl,
    total_memory_mb: updates.total_memory_mb !== undefined ? Math.max(512, Number(updates.total_memory_mb)) : existing.total_memory_mb,
    total_disk_mb: updates.total_disk_mb !== undefined ? Math.max(1024, Number(updates.total_disk_mb)) : existing.total_disk_mb,
    total_cpu_cores: updates.total_cpu_cores !== undefined ? Math.max(1, Number(updates.total_cpu_cores)) : existing.total_cpu_cores,
    location: updates.location !== undefined ? updates.location.trim() : existing.location,
    status: updates.status !== undefined ? updates.status : existing.status,
  };

  nodes[idx] = updated;
  await writeJSON(NODES_FILE, nodes);
  const allocs = await readAllAllocations();
  return toPublicNode(updated, allocs);
}

export async function regenerateRemoteNodeToken(nodeId: string): Promise<{ setupToken: string; node: PublicNodeDTO } | null> {
  if (nodeId === "local") return null;
  const nodes = await readStoredNodes();
  const idx = nodes.findIndex((n) => n.id === nodeId);
  if (idx === -1) return null;

  const rawToken = generateDaemonToken();
  nodes[idx].daemon_token_hash = sha256Hex(rawToken);
  nodes[idx].daemon_token_enc = encryptNodeToken(rawToken);
  await writeJSON(NODES_FILE, nodes);

  const allocs = await readAllAllocations();
  return { setupToken: rawToken, node: toPublicNode(nodes[idx], allocs) };
}

export async function deleteRemoteNode(nodeId: string): Promise<{ deleted: boolean; reason?: string }> {
  if (nodeId === "local") return { deleted: false, reason: "Cannot delete the built-in controller node." };
  const servers: any[] = (await readJSON("servers.json")) || [];
  if (servers.some((s) => (s.node_id || s.nodeId) === nodeId)) {
    return { deleted: false, reason: "Cannot delete node while servers are still assigned to it." };
  }

  const nodes = await readStoredNodes();
  const nextNodes = nodes.filter((n) => n.id !== nodeId);
  if (nextNodes.length === nodes.length) {
    return { deleted: false, reason: "Node not found." };
  }
  await writeJSON(NODES_FILE, nextNodes);

  const allocs = await readAllAllocations();
  await writeAllAllocations(allocs.filter((a) => a.node_id !== nodeId));
  return { deleted: true };
}

function clampOptionalNumber(value: unknown, min: number, max: number): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(max, Math.max(min, n));
}

function cleanOptionalString(value: unknown, maxLen = 120): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

export async function recordNodeHeartbeat(
  nodeId: string,
  telemetry: {
    total_memory_mb?: number;
    free_memory_mb?: number;
    total_disk_mb?: number;
    free_disk_mb?: number;
    total_cpu_cores?: number;
    cpu_usage_pct?: number;
    uptime_sec?: number;
    hostname?: string;
    agent_version?: string;
    connection_mode?: NodeConnectionMode;
    reported_ip?: string;
    os_info?: string;
  }
): Promise<NodeRecord | null> {
  const nodes = await readStoredNodes();
  const idx = nodes.findIndex((n) => n.id === nodeId);
  if (idx === -1) return null;

  const current = nodes[idx];
  const totalMem = clampOptionalNumber(telemetry.total_memory_mb, 128, 16_777_216);
  const freeMem = clampOptionalNumber(telemetry.free_memory_mb, 0, 16_777_216);
  const totalDisk = clampOptionalNumber(telemetry.total_disk_mb, 256, 1_000_000_000);
  const freeDisk = clampOptionalNumber(telemetry.free_disk_mb, 0, 1_000_000_000);
  const cpuCores = clampOptionalNumber(telemetry.total_cpu_cores, 1, 1024);
  const cpuUsage = clampOptionalNumber(telemetry.cpu_usage_pct, 0, 100);
  const uptimeSec = clampOptionalNumber(telemetry.uptime_sec, 0, 1_000_000_000);
  const hostname = cleanOptionalString(telemetry.hostname, 128);
  const osInfo = cleanOptionalString(telemetry.os_info, 160);
  const agentVersion = cleanOptionalString(telemetry.agent_version, 40);
  const reportedIp = cleanOptionalString(telemetry.reported_ip, 128);
  const mode =
    telemetry.connection_mode === "websocket" || telemetry.connection_mode === "http" || telemetry.connection_mode === "daemon"
      ? telemetry.connection_mode
      : current.connection_mode;

  const shouldPopulateFqdn =
    (!current.fqdn_or_ip || current.fqdn_or_ip === "auto" || current.fqdn_or_ip === "pending") &&
    reportedIp &&
    !/[\s/@?\\#]/.test(reportedIp);

  const updated: NodeRecord = {
    ...current,
    fqdn_or_ip: shouldPopulateFqdn ? reportedIp! : current.fqdn_or_ip,
    total_memory_mb: totalMem ? Math.round(totalMem) : current.total_memory_mb,
    free_memory_mb: freeMem !== undefined ? Math.round(freeMem) : current.free_memory_mb,
    total_disk_mb: totalDisk ? Math.round(totalDisk) : current.total_disk_mb,
    free_disk_mb: freeDisk !== undefined ? Math.round(freeDisk) : current.free_disk_mb,
    total_cpu_cores: cpuCores ? Math.round(cpuCores) : current.total_cpu_cores,
    cpu_usage_pct: cpuUsage !== undefined ? Math.round(cpuUsage * 10) / 10 : current.cpu_usage_pct,
    uptime_sec: uptimeSec !== undefined ? Math.round(uptimeSec) : current.uptime_sec,
    hostname: hostname || current.hostname,
    agent_version: agentVersion || current.agent_version,
    connection_mode: mode,
    os_info: osInfo || current.os_info,
    last_heartbeat_at: new Date().toISOString(),
    disconnected_at: null,
    status: current.status === "maintenance" ? "maintenance" : "online",
  };

  nodes[idx] = updated;
  await writeJSON(NODES_FILE, nodes);
  return updated;
}

export async function markNodeDisconnected(nodeId: string): Promise<NodeRecord | null> {
  const nodes = await readStoredNodes();
  const idx = nodes.findIndex((n) => n.id === nodeId);
  if (idx === -1) return null;

  const current = nodes[idx];
  const updated: NodeRecord = {
    ...current,
    disconnected_at: new Date().toISOString(),
    status: current.status === "maintenance" ? "maintenance" : "offline",
  };

  nodes[idx] = updated;
  await writeJSON(NODES_FILE, nodes);
  return updated;
}

export async function markStaleNodesOffline(): Promise<number> {
  const nodes = await readStoredNodes();
  const now = Date.now();
  let changed = 0;

  for (let i = 0; i < nodes.length; i++) {
    const nextStatus = evaluateNodeHealthStatus(nodes[i], now);
    if (nodes[i].status !== nextStatus) {
      nodes[i].status = nextStatus;
      changed++;
    }
  }

  if (changed > 0) {
    await writeJSON(NODES_FILE, nodes);
  }
  return changed;
}

export async function verifyNodeBearerToken(rawToken: string): Promise<NodeRecord | null> {
  if (!rawToken) return null;
  const incomingHash = sha256Hex(rawToken);
  const nodes = await readStoredNodes();
  for (const node of nodes) {
    if (!node.daemon_token_hash || node.daemon_token_hash.length !== incomingHash.length) continue;
    const match = crypto.timingSafeEqual(
      Buffer.from(node.daemon_token_hash, "hex"),
      Buffer.from(incomingHash, "hex")
    );
    if (match) return node;
  }
  return null;
}

export async function addNodeAllocations(
  nodeId: string,
  ip: string,
  startPort: number,
  endPort: number
): Promise<{ created: NodeAllocation[]; skipped: number[] }> {
  const all = await readAllAllocations();
  const { created, skipped } = expandPortRange(nodeId, ip, startPort, endPort, all, () => crypto.randomUUID());
  if (created.length > 0) {
    await writeAllAllocations([...all, ...created]);
  }
  return { created, skipped };
}

export async function deleteNodeAllocation(nodeId: string, allocationId: string): Promise<{ deleted: boolean; reason?: string }> {
  const all = await readAllAllocations();
  const target = all.find((a) => a.id === allocationId && a.node_id === nodeId);
  if (!target) return { deleted: false, reason: "Allocation not found" };
  if (target.server_id) return { deleted: false, reason: "Allocation is currently assigned to a server" };

  await writeAllAllocations(all.filter((a) => a.id !== allocationId));
  return { deleted: true };
}

export async function assignAllocation(allocationId: string, serverId: string): Promise<NodeAllocation | null> {
  const all = await readAllAllocations();
  const idx = all.findIndex((a) => a.id === allocationId);
  if (idx === -1 || all[idx].server_id) return null;
  all[idx].server_id = serverId;
  await writeAllAllocations(all);
  return all[idx];
}

export async function releaseAllocationsForServer(serverId: string): Promise<void> {
  const all = await readAllAllocations();
  let changed = false;
  for (const alloc of all) {
    if (alloc.server_id === serverId) {
      alloc.server_id = null;
      changed = true;
    }
  }
  if (changed) await writeAllAllocations(all);
}
