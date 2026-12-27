import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateNodeHealthStatus,
  expandPortRange,
  selectBestNodeAndAllocation,
  NodeAllocation,
  NodeRecord,
} from "./nodeScheduler";

const makeNode = (overrides: Partial<NodeRecord>): NodeRecord => ({
  id: "node-1",
  name: "Node 1",
  fqdn_or_ip: "10.0.0.1",
  daemon_port: 8080,
  total_memory_mb: 16384,
  total_disk_mb: 102400,
  total_cpu_cores: 8,
  location: "eu-west",
  status: "online",
  last_heartbeat_at: new Date().toISOString(),
  ...overrides,
});

const makeAlloc = (overrides: Partial<NodeAllocation>): NodeAllocation => ({
  id: "alloc-1",
  node_id: "node-1",
  ip: "0.0.0.0",
  port: 25565,
  server_id: null,
  ...overrides,
});

test("selectBestNodeAndAllocation chooses online node with highest available RAM and free port", () => {
  const nodes: NodeRecord[] = [
    makeNode({ id: "n-offline", status: "offline", free_memory_mb: 32768 }),
    makeNode({ id: "n-maint", status: "maintenance", free_memory_mb: 32768 }),
    makeNode({ id: "n-low", free_memory_mb: 4096, total_memory_mb: 8192 }),
    makeNode({ id: "n-best", free_memory_mb: 12288, total_memory_mb: 16384 }),
  ];
  const allocs: NodeAllocation[] = [
    makeAlloc({ id: "a1", node_id: "n-offline", port: 25565 }),
    makeAlloc({ id: "a2", node_id: "n-low", port: 25565 }),
    makeAlloc({ id: "a3", node_id: "n-best", port: 25565, server_id: "srv-used" }),
    makeAlloc({ id: "a4", node_id: "n-best", port: 25566, server_id: null }),
  ];

  const picked = selectBestNodeAndAllocation(nodes, allocs, [], {
    requiredMemoryMb: 4096,
    requiredDiskMb: 10240,
  });

  assert.ok(picked);
  assert.equal(picked.node.id, "n-best");
  assert.equal(picked.allocation.id, "a4");
  assert.equal(picked.allocation.port, 25566);
});

test("selectBestNodeAndAllocation returns null when no node has free allocations or capacity", () => {
  const nodes = [makeNode({ id: "n1", free_memory_mb: 2048 })];
  const allocs = [makeAlloc({ id: "a1", node_id: "n1", server_id: null })];

  const tooMuchRam = selectBestNodeAndAllocation(nodes, allocs, [], {
    requiredMemoryMb: 4096,
    requiredDiskMb: 1024,
  });
  assert.equal(tooMuchRam, null);

  const noFreePort = selectBestNodeAndAllocation(
    [makeNode({ id: "n1", free_memory_mb: 8192 })],
    [makeAlloc({ id: "a1", node_id: "n1", server_id: "existing" })],
    [],
    { requiredMemoryMb: 2048, requiredDiskMb: 1024 }
  );
  assert.equal(noFreePort, null);
});

test("expandPortRange prevents duplicate port conflicts on the same node/IP", () => {
  const existing = [makeAlloc({ id: "a1", node_id: "n1", ip: "0.0.0.0", port: 25566 })];
  let seq = 0;
  const { created, skipped } = expandPortRange("n1", "0.0.0.0", 25565, 25567, existing, () => `id-${++seq}`);

  assert.equal(created.length, 2);
  assert.deepEqual(created.map((c) => c.port), [25565, 25567]);
  assert.deepEqual(skipped, [25566]);
});

test("evaluateNodeHealthStatus marks missed heartbeats offline (30s), handles disconnect, and preserves maintenance", () => {
  const now = Date.now();
  assert.equal(
    evaluateNodeHealthStatus({ status: "online", last_heartbeat_at: new Date(now - 10_000).toISOString() }, now),
    "online"
  );
  assert.equal(
    evaluateNodeHealthStatus({ status: "online", last_heartbeat_at: new Date(now - 35_000).toISOString() }, now),
    "offline"
  );
  // Instant offline when disconnected_at >= last_heartbeat_at even within 30s
  assert.equal(
    evaluateNodeHealthStatus(
      {
        status: "offline",
        last_heartbeat_at: new Date(now - 5_000).toISOString(),
        disconnected_at: new Date(now - 1_000).toISOString(),
      },
      now
    ),
    "offline"
  );
  // Reconnect heartbeat newer than disconnected_at brings node online
  assert.equal(
    evaluateNodeHealthStatus(
      {
        status: "online",
        last_heartbeat_at: new Date(now).toISOString(),
        disconnected_at: new Date(now - 5_000).toISOString(),
      },
      now
    ),
    "online"
  );
  assert.equal(
    evaluateNodeHealthStatus({ status: "maintenance", last_heartbeat_at: new Date(now - 120_000).toISOString() }, now),
    "maintenance"
  );
});
