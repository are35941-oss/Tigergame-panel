import { listAllNodes, markStaleNodesOffline, recordNodeHeartbeat } from "./nodeStore.js";
import { nodeDaemonClient } from "./nodeClient.js";
import { getActiveAgentCount } from "./nodeAgentGateway.js";

const POLL_INTERVAL_MS = 10_000;
let timer: NodeJS.Timeout | null = null;
let isPolling = false;

export async function pollRemoteNodesOnce(): Promise<void> {
  if (isPolling) return;
  isPolling = true;
  try {
    const nodes = await listAllNodes(false);
    await Promise.allSettled(
      nodes.map(async (node) => {
        if (node.status === "maintenance") return;
        // Agent-mode / active WebSocket nodes push live heartbeats outbound; only pull-daemon nodes are polled actively
        if (
          getActiveAgentCount(node.id) > 0 ||
          !node.fqdn_or_ip ||
          node.fqdn_or_ip === "auto" ||
          node.fqdn_or_ip === "pending" ||
          node.connection_mode === "websocket" ||
          node.connection_mode === "http"
        ) {
          return;
        }
        try {
          const health = await nodeDaemonClient.getHealth(node);
          await recordNodeHeartbeat(node.id, {
            total_memory_mb: health.totalMemoryMb,
            free_memory_mb: health.freeMemoryMb,
            total_disk_mb: health.totalDiskMb,
            free_disk_mb: health.freeDiskMb,
            total_cpu_cores: health.cpuCores,
            cpu_usage_pct: health.cpuUsagePct,
            uptime_sec: health.uptimeSeconds,
            hostname: health.hostname,
            connection_mode: "daemon",
            os_info: health.os,
          });
        } catch {
          // Missed ping handled cleanly by markStaleNodesOffline after 30s threshold
        }
      })
    );
    await markStaleNodesOffline();
  } catch (err) {
    console.error("[nodeMonitor] Heartbeat sweep error:", err);
  } finally {
    isPolling = false;
  }
}

export function startNodeHeartbeatMonitor(): void {
  if (timer) return;
  timer = setInterval(() => {
    pollRemoteNodesOnce().catch(() => {});
  }, POLL_INTERVAL_MS);
  setTimeout(() => {
    pollRemoteNodesOnce().catch(() => {});
  }, 3000);
}
