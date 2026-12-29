import { Router } from "express";
import fs from "fs";
import path from "path";
import { requireAuth } from "../middleware/auth.js";
import { readJSON } from "../services/db.js";
import {
  addNodeAllocations,
  createRemoteNode,
  deleteNodeAllocation,
  deleteRemoteNode,
  getNodeById,
  listAllNodes,
  listPublicNodes,
  markNodeDisconnected,
  readAllAllocations,
  recordNodeHeartbeat,
  regenerateRemoteNodeToken,
  updateRemoteNode,
  verifyNodeBearerToken,
} from "../services/nodeStore.js";
import { nodeDaemonClient, NodeOfflineError } from "../services/nodeClient.js";
import { selectBestNodeAndAllocation, evaluateNodeHealthStatus } from "../../utils/nodeScheduler.js";
import { getActiveAgentCount } from "../services/nodeAgentGateway.js";
import {
  buildNodeInstallScript,
  buildOneLineCurlInstallCommand,
  isValidNodeTokenFormat,
  sanitizePanelOrigin,
} from "../../utils/nodeInstaller.js";

const router = Router();

function inferPanelUrl(req: any): string {
  if (process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL)) {
    return process.env.APP_URL.replace(/\/+$/, "");
  }
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto = typeof protoHeader === "string" && protoHeader.trim() ? protoHeader.split(",")[0].trim() : req.protocol || "http";
  const hostHeader = req.headers["x-forwarded-host"] || req.headers.host || `127.0.0.1:${process.env.PORT || 3000}`;
  const host = typeof hostHeader === "string" ? hostHeader.split(",")[0].trim() : String(hostHeader);
  return `${proto}://${host}`;
}

function buildAgentLaunchPayload(req: any, node: any, setupToken: string) {
  const panelUrl = sanitizePanelOrigin(inferPanelUrl(req));
  return {
    panelUrl,
    oneLineCommand: `node node-agent.js --panel ${panelUrl} --token ${setupToken}`,
    remoteOneLineCommand: buildOneLineCurlInstallCommand(panelUrl, setupToken),
    agentEnvSnippet: [
      `PANEL_URL=${panelUrl}`,
      `NODE_TOKEN=${setupToken}`,
    ].join("\n"),
    daemonEnvSnippet: [
      `PANEL_URL=${panelUrl}`,
      `NODE_TOKEN=${setupToken}`,
      `DAEMON_PORT=${node.daemon_port || 8080}`,
      `DAEMON_TOKEN=${setupToken}`,
      `USE_DOCKER=true`,
    ].join("\n"),
  };
}

function extractNodeBearerToken(req: any): string {
  const auth = req.headers.authorization || "";
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers["x-node-token"];
  return typeof headerToken === "string" ? headerToken.trim() : "";
}

function extractRemoteIp(req: any): string | undefined {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim().replace(/^::ffff:/, "");
  }
  const addr = req.socket?.remoteAddress;
  return typeof addr === "string" ? addr.replace(/^::ffff:/, "") : undefined;
}

// Public static download for the zero-dependency node-agent.js script (contains zero secrets)
router.get("/agent.js", (_req, res) => {
  try {
    const agentPath = path.join(process.cwd(), "node-agent.js");
    if (!fs.existsSync(agentPath)) {
      return res.status(404).type("text/plain").send("// node-agent.js not found on controller");
    }
    const script = fs.readFileSync(agentPath, "utf8");
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.send(script);
  } catch (err: any) {
    res.status(500).type("text/plain").send(`// Error loading node-agent.js: ${err.message}`);
  }
});

// Public one-line VPS auto-installer script (installs Node.js + node-agent.js + systemd/nohup service)
router.get("/install.sh", (req, res) => {
  try {
    const queryToken = typeof req.query.token === "string" ? req.query.token.trim() : "";
    if (queryToken && !isValidNodeTokenFormat(queryToken)) {
      return res.status(400).type("text/plain").send("# Invalid node token format\nexit 1\n");
    }
    const panelUrl = sanitizePanelOrigin(inferPanelUrl(req));
    const script = buildNodeInstallScript({
      panelUrl,
      defaultToken: queryToken || undefined,
    });
    res.setHeader("Content-Type", "text/x-shellscript; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.send(script);
  } catch (err: any) {
    res.status(400).type("text/plain").send(`# Unable to generate installer: ${err?.message || "Invalid request"}\nexit 1\n`);
  }
});

// Push-heartbeat endpoint authenticated directly by per-node NODE_TOKEN
router.post("/heartbeat", async (req, res) => {
  try {
    const token = extractNodeBearerToken(req);
    const node = await verifyNodeBearerToken(token);
    if (!node) {
      return res.status(401).json({ error: "Invalid NODE_TOKEN" });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const updated = await recordNodeHeartbeat(node.id, {
      ...body,
      connection_mode: body.connection_mode === "daemon" ? "daemon" : "http",
      reported_ip: body.reported_ip || extractRemoteIp(req),
    });
    res.json({
      success: true,
      nodeId: node.id,
      name: node.name,
      status: updated?.status,
      last_heartbeat_at: updated?.last_heartbeat_at,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Graceful offline endpoint when an HTTP-mode node-agent exits cleanly
router.post("/agent/disconnect", async (req, res) => {
  try {
    const token = extractNodeBearerToken(req);
    const node = await verifyNodeBearerToken(token);
    if (!node) {
      return res.status(401).json({ error: "Invalid NODE_TOKEN" });
    }
    const updated = await markNodeDisconnected(node.id);
    res.json({ success: true, status: updated?.status || "offline" });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.use(requireAuth);

router.get("/", async (_req, res) => {
  try {
    const nodes = await listPublicNodes();
    res.json(nodes);
  } catch (err) {
    console.error("Error loading nodes:", err);
    res.status(500).json({ error: "Failed to load nodes" });
  }
});

router.get("/allocations", async (_req, res) => {
  try {
    const allocations = await readAllAllocations();
    res.json(allocations);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:id/allocations", async (req, res) => {
  try {
    const all = await readAllAllocations();
    res.json(all.filter((a) => a.node_id === req.params.id));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/schedule-preview", async (req, res) => {
  try {
    const { ramGb = 4, diskGb = 10, location = "any", nodeId, port } = req.body || {};
    const [nodes, allocations, servers] = await Promise.all([
      listAllNodes(true),
      readAllAllocations(),
      readJSON("servers.json").then((s) => (Array.isArray(s) ? s : [])),
    ]);

    const result = selectBestNodeAndAllocation(nodes, allocations, servers, {
      requiredMemoryMb: Number(ramGb) * 1024,
      requiredDiskMb: Number(diskGb) * 1024,
      preferredNodeId: nodeId || undefined,
      preferredLocation: location || "any",
      preferredPort: port ? Number(port) : undefined,
      allowLocalFallback: true,
    });

    if (!result) {
      return res.json({ scheduled: false, reason: "No online node with sufficient capacity and unassigned port allocation." });
    }

    res.json({
      scheduled: true,
      node: {
        id: result.node.id,
        name: result.node.name,
        location: result.node.location,
        fqdn_or_ip: result.node.fqdn_or_ip,
      },
      allocation: result.allocation,
      availableMemoryMb: result.availableMemoryMb,
      availableDiskMb: result.availableDiskMb,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/", async (req, res) => {
  const user = (req as any).user;
  if (!user || (user.role !== "admin" && user.role !== "owner")) {
    return res.status(403).json({ error: "Forbidden: Admin access required" });
  }

  try {
    const {
      name,
      fqdn_or_ip,
      hostname,
      ip,
      daemon_port,
      apiPort,
      use_ssl,
      ssl,
      total_memory_mb,
      memory,
      total_disk_mb,
      disk,
      total_cpu_cores,
      location,
      token,
      defaultPortRangeStart,
      defaultPortRangeEnd,
    } = req.body;

    const targetHost = fqdn_or_ip || hostname || ip || "auto";
    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: "Node name is required" });
    }

    const created = await createRemoteNode({
      name,
      fqdn_or_ip: targetHost,
      daemon_port: Number(daemon_port || apiPort || 8080),
      use_ssl: Boolean(use_ssl ?? ssl),
      total_memory_mb: Number(total_memory_mb || memory || 8192),
      total_disk_mb: Number(total_disk_mb || disk || 51200),
      total_cpu_cores: Number(total_cpu_cores || 4),
      location: location || "Global",
      customToken: token,
      defaultPortRangeStart: defaultPortRangeStart ? Number(defaultPortRangeStart) : undefined,
      defaultPortRangeEnd: defaultPortRangeEnd ? Number(defaultPortRangeEnd) : undefined,
    });

    const launch = buildAgentLaunchPayload(req, created.node, created.setupToken);
    res.status(201).json({
      success: true,
      node: created.node,
      setupToken: created.setupToken,
      createdAllocations: created.createdAllocations,
      ...launch,
    });
  } catch (err: any) {
    console.error("Error creating node:", err);
    res.status(400).json({ error: err.message || "Failed to save node" });
  }
});

router.put("/:id", async (req, res) => {
  const user = (req as any).user;
  if (!user || (user.role !== "admin" && user.role !== "owner")) {
    return res.status(403).json({ error: "Forbidden: Admin access required" });
  }

  try {
    const updated = await updateRemoteNode(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: "Remote node not found" });
    }
    res.json({ success: true, node: updated });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.delete("/:id", async (req, res) => {
  const user = (req as any).user;
  if (!user || (user.role !== "admin" && user.role !== "owner")) {
    return res.status(403).json({ error: "Forbidden: Admin access required" });
  }

  try {
    const result = await deleteRemoteNode(req.params.id);
    if (!result.deleted) {
      return res.status(400).json({ error: result.reason || "Unable to delete node" });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/token", async (req, res) => {
  const user = (req as any).user;
  if (!user || (user.role !== "admin" && user.role !== "owner")) {
    return res.status(403).json({ error: "Forbidden: Admin access required" });
  }

  try {
    const rotated = await regenerateRemoteNodeToken(req.params.id);
    if (!rotated) {
      return res.status(404).json({ error: "Remote node not found" });
    }
    const launch = buildAgentLaunchPayload(req, rotated.node, rotated.setupToken);
    res.json({
      success: true,
      node: rotated.node,
      setupToken: rotated.setupToken,
      ...launch,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/:id/allocations", async (req, res) => {
  const user = (req as any).user;
  if (!user || (user.role !== "admin" && user.role !== "owner")) {
    return res.status(403).json({ error: "Forbidden: Admin access required" });
  }

  try {
    const node = await getNodeById(req.params.id);
    if (!node) return res.status(404).json({ error: "Node not found" });

    const ip = String(req.body?.ip || node.fqdn_or_ip || "0.0.0.0");
    const startPort = Number(req.body?.startPort || req.body?.port);
    const endPort = Number(req.body?.endPort || startPort);
    const result = await addNodeAllocations(node.id, ip, startPort, endPort);

    res.status(201).json({
      success: true,
      created: result.created,
      skipped: result.skipped,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

router.delete("/:id/allocations/:allocId", async (req, res) => {
  const user = (req as any).user;
  if (!user || (user.role !== "admin" && user.role !== "owner")) {
    return res.status(403).json({ error: "Forbidden: Admin access required" });
  }

  try {
    const result = await deleteNodeAllocation(req.params.id, req.params.allocId);
    if (!result.deleted) {
      return res.status(400).json({ error: result.reason });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/:id/health", async (req, res) => {
  try {
    const node = await getNodeById(req.params.id);
    if (!node) {
      return res.status(404).json({ error: "Node not found" });
    }
    if (node.isLocal) {
      return res.json({ status: "healthy", nodeStatus: "online", message: "Controller local node online" });
    }

    const activeWsCount = getActiveAgentCount(node.id);
    const isOutboundPushNode =
      activeWsCount > 0 ||
      !node.fqdn_or_ip ||
      node.fqdn_or_ip === "auto" ||
      node.fqdn_or_ip === "pending" ||
      node.connection_mode === "websocket" ||
      node.connection_mode === "http";

    if (isOutboundPushNode) {
      const evaluatedStatus = evaluateNodeHealthStatus(node);
      if (evaluatedStatus === "online" || activeWsCount > 0) {
        return res.json({
          status: "healthy",
          nodeStatus: node.status === "maintenance" ? "maintenance" : "online",
          mode: activeWsCount > 0 ? "websocket" : node.connection_mode || "http",
          last_heartbeat_at: node.last_heartbeat_at,
        });
      }
      return res.status(503).json({
        status: "unreachable",
        nodeStatus: node.status === "maintenance" ? "maintenance" : "offline",
        error: "Outbound agent is not currently connected. Start node-agent.js or configure PANEL_URL on the node.",
      });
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
        os_info: health.os,
      });
      res.json({ status: "healthy", nodeStatus: node.status === "maintenance" ? "maintenance" : "online", health });
    } catch (err: any) {
      if (err instanceof NodeOfflineError && node.status !== "maintenance") {
        await updateRemoteNode(node.id, { status: "offline" }).catch(() => {});
      }
      const statusCode = err instanceof NodeOfflineError ? 503 : 502;
      res.status(statusCode).json({
        status: "unreachable",
        nodeStatus: node.status === "maintenance" ? "maintenance" : "offline",
        error: err.message,
      });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
