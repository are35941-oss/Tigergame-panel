export type NodeStatus = "online" | "offline" | "maintenance";
export type NodeConnectionMode = "websocket" | "http" | "daemon";

export interface NodeRecord {
  id: string;
  name: string;
  fqdn_or_ip: string;
  daemon_port: number;
  use_ssl?: boolean;
  daemon_token_hash?: string;
  daemon_token_enc?: string;
  total_memory_mb: number;
  total_disk_mb: number;
  total_cpu_cores: number;
  free_memory_mb?: number;
  free_disk_mb?: number;
  cpu_usage_pct?: number;
  uptime_sec?: number;
  hostname?: string;
  agent_version?: string;
  connection_mode?: NodeConnectionMode;
  os_info?: string;
  location: string;
  status: NodeStatus;
  last_heartbeat_at: string | null;
  disconnected_at?: string | null;
  isLocal?: boolean;
  createdAt?: string;
}

export interface NodeAllocation {
  id: string;
  node_id: string;
  ip: string;
  port: number;
  alias?: string;
  server_id: string | null;
  created_at?: string;
}

export interface ServerResourceSlice {
  id: string;
  node_id?: string;
  nodeId?: string;
  ram?: number; // GB
  disk?: number; // GB
}

export interface ScheduleRequest {
  requiredMemoryMb: number;
  requiredDiskMb: number;
  preferredNodeId?: string;
  preferredLocation?: string;
  preferredPort?: number;
  allowLocalFallback?: boolean;
}

export interface ScheduleResult {
  node: NodeRecord;
  allocation: NodeAllocation;
  availableMemoryMb: number;
  availableDiskMb: number;
}

export const HEARTBEAT_OFFLINE_THRESHOLD_MS = 30_000;

export function evaluateNodeHealthStatus(
  node: Pick<NodeRecord, "status" | "last_heartbeat_at" | "disconnected_at" | "isLocal">,
  nowMs: number = Date.now(),
  offlineThresholdMs: number = HEARTBEAT_OFFLINE_THRESHOLD_MS
): NodeStatus {
  if (node.isLocal) return "online";
  if (node.status === "maintenance") return "maintenance";
  if (!node.last_heartbeat_at) return "offline";
  const lastPingMs = new Date(node.last_heartbeat_at).getTime();
  if (Number.isNaN(lastPingMs)) return "offline";

  if (node.disconnected_at) {
    const disconnectedMs = new Date(node.disconnected_at).getTime();
    if (!Number.isNaN(disconnectedMs) && disconnectedMs >= lastPingMs) {
      return "offline";
    }
  }

  return nowMs - lastPingMs <= offlineThresholdMs ? "online" : "offline";
}

export function computeNodeAvailableResources(
  node: NodeRecord,
  servers: ServerResourceSlice[] = []
): { availableMemoryMb: number; availableDiskMb: number } {
  const allocatedMemMb = servers
    .filter((s) => (s.node_id || s.nodeId || "local") === node.id)
    .reduce((acc, s) => acc + Math.max(0, Number(s.ram || 0)) * 1024, 0);

  const allocatedDiskMb = servers
    .filter((s) => (s.node_id || s.nodeId || "local") === node.id)
    .reduce((acc, s) => acc + Math.max(0, Number(s.disk || 0)) * 1024, 0);

  const capacityMemMb = Math.max(0, node.total_memory_mb - allocatedMemMb);
  const capacityDiskMb = Math.max(0, node.total_disk_mb - allocatedDiskMb);

  const availableMemoryMb =
    typeof node.free_memory_mb === "number" && node.free_memory_mb >= 0
      ? Math.min(node.free_memory_mb, capacityMemMb > 0 ? capacityMemMb : node.free_memory_mb)
      : capacityMemMb;

  const availableDiskMb =
    typeof node.free_disk_mb === "number" && node.free_disk_mb >= 0
      ? Math.min(node.free_disk_mb, capacityDiskMb > 0 ? capacityDiskMb : node.free_disk_mb)
      : capacityDiskMb;

  return { availableMemoryMb, availableDiskMb };
}

export function selectBestNodeAndAllocation(
  nodes: NodeRecord[],
  allocations: NodeAllocation[],
  servers: ServerResourceSlice[],
  request: ScheduleRequest
): ScheduleResult | null {
  const candidateNodes = nodes.filter((node) => {
    if (node.status !== "online") return false;
    if (!request.allowLocalFallback && node.isLocal && nodes.some((n) => !n.isLocal && n.status === "online")) {
      // Prefer remote worker nodes when auto-scheduling unless none are online or local is requested
      if (!request.preferredNodeId) return false;
    }
    if (request.preferredNodeId && node.id !== request.preferredNodeId) return false;
    if (
      request.preferredLocation &&
      request.preferredLocation !== "any" &&
      node.location.toLowerCase() !== request.preferredLocation.toLowerCase()
    ) {
      return false;
    }
    return true;
  });

  const scored: ScheduleResult[] = [];

  for (const node of candidateNodes) {
    const { availableMemoryMb, availableDiskMb } = computeNodeAvailableResources(node, servers);
    if (availableMemoryMb < request.requiredMemoryMb) continue;
    if (availableDiskMb < request.requiredDiskMb) continue;

    const freeAllocations = allocations
      .filter((a) => a.node_id === node.id && !a.server_id)
      .sort((a, b) => a.port - b.port);

    if (freeAllocations.length === 0) continue;

    let chosenAllocation = freeAllocations[0];
    if (request.preferredPort) {
      const exact = freeAllocations.find((a) => a.port === request.preferredPort);
      if (!exact) continue;
      chosenAllocation = exact;
    }

    scored.push({
      node,
      allocation: chosenAllocation,
      availableMemoryMb,
      availableDiskMb,
    });
  }

  if (scored.length === 0) return null;

  scored.sort((a, b) => {
    const memDiff = b.availableMemoryMb - a.availableMemoryMb;
    if (memDiff !== 0) return memDiff;
    return b.availableDiskMb - a.availableDiskMb;
  });

  return scored[0];
}

export function expandPortRange(
  nodeId: string,
  ip: string,
  startPort: number,
  endPort: number,
  existingAllocations: NodeAllocation[],
  createId: () => string
): { created: NodeAllocation[]; skipped: number[] } {
  if (!Number.isInteger(startPort) || !Number.isInteger(endPort) || startPort < 1 || endPort > 65535 || startPort > endPort) {
    throw new Error("Invalid port range. Ports must be between 1 and 65535 with start <= end.");
  }
  if (endPort - startPort > 200) {
    throw new Error("Cannot allocate more than 200 ports in a single batch.");
  }

  const normalizedIp = ip.trim() || "0.0.0.0";
  const existingKeys = new Set(
    existingAllocations
      .filter((a) => a.node_id === nodeId)
      .map((a) => `${a.ip}:${a.port}`)
  );

  const created: NodeAllocation[] = [];
  const skipped: number[] = [];

  for (let port = startPort; port <= endPort; port++) {
    const key = `${normalizedIp}:${port}`;
    if (existingKeys.has(key)) {
      skipped.push(port);
      continue;
    }
    created.push({
      id: createId(),
      node_id: nodeId,
      ip: normalizedIp,
      port,
      server_id: null,
      created_at: new Date().toISOString(),
    });
  }

  return { created, skipped };
}
