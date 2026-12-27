import type { IncomingMessage, Server as HttpServer } from "http";
import { WebSocket, WebSocketServer } from "ws";
import { markNodeDisconnected, recordNodeHeartbeat, verifyNodeBearerToken } from "./nodeStore.js";

const activeSocketsByNode = new Map<string, Set<WebSocket>>();

function extractToken(req: IncomingMessage, requestUrl: URL): string {
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  const headerToken = req.headers["x-node-token"];
  if (typeof headerToken === "string" && headerToken.trim()) {
    return headerToken.trim();
  }
  const queryToken = requestUrl.searchParams.get("token");
  if (queryToken && queryToken.trim()) {
    return queryToken.trim();
  }
  return "";
}

function extractClientIp(req: IncomingMessage): string | undefined {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    const first = forwarded.split(",")[0].trim();
    if (first) return first.replace(/^::ffff:/, "");
  }
  const remote = req.socket?.remoteAddress;
  if (!remote) return undefined;
  return remote.replace(/^::ffff:/, "");
}

export function getActiveAgentCount(nodeId: string): number {
  return activeSocketsByNode.get(nodeId)?.size || 0;
}

export function attachNodeAgentWebSocket(httpServer: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });

  const pingInterval = setInterval(() => {
    for (const sockets of activeSocketsByNode.values()) {
      for (const ws of sockets) {
        const flagged = ws as WebSocket & { isAlive?: boolean };
        if (flagged.isAlive === false) {
          flagged.terminate();
          continue;
        }
        flagged.isAlive = false;
        try {
          ws.ping();
        } catch {
          // ignore closed socket
        }
      }
    }
  }, 15_000);

  wss.on("close", () => clearInterval(pingInterval));

  httpServer.on("upgrade", async (req, socket, head) => {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url || "/", "http://localhost");
    } catch {
      return;
    }

    if (parsedUrl.pathname !== "/ws/node-agent") {
      return;
    }

    const token = extractToken(req, parsedUrl);
    const node = await verifyNodeBearerToken(token).catch(() => null);
    if (!node) {
      try {
        socket.write("HTTP/1.1 401 Unauthorized\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nInvalid NODE_TOKEN");
      } catch {
        // ignore write failure
      }
      socket.destroy();
      return;
    }

    const clientIp = extractClientIp(req);
    wss.handleUpgrade(req, socket, head, (ws) => {
      void handleAgentSocketConnection(ws, node.id, node.name, clientIp);
    });
  });

  return wss;
}

async function handleAgentSocketConnection(
  ws: WebSocket,
  nodeId: string,
  nodeName: string,
  clientIp?: string
) {
  const flagged = ws as WebSocket & { isAlive?: boolean };
  flagged.isAlive = true;
  ws.on("pong", () => {
    flagged.isAlive = true;
  });

  let nodeSockets = activeSocketsByNode.get(nodeId);
  if (!nodeSockets) {
    nodeSockets = new Set<WebSocket>();
    activeSocketsByNode.set(nodeId, nodeSockets);
  }
  nodeSockets.add(ws);

  await recordNodeHeartbeat(nodeId, {
    connection_mode: "websocket",
    reported_ip: clientIp,
  }).catch(() => {});

  try {
    ws.send(
      JSON.stringify({
        type: "welcome",
        nodeId,
        nodeName,
        heartbeatIntervalMs: 12_000,
      })
    );
  } catch {
    // ignore
  }

  let closed = false;
  const cleanup = async () => {
    if (closed) return;
    closed = true;
    const set = activeSocketsByNode.get(nodeId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        activeSocketsByNode.delete(nodeId);
        await markNodeDisconnected(nodeId).catch(() => {});
      }
    }
  };

  ws.on("message", async (rawData) => {
    let msg: any = null;
    try {
      msg = JSON.parse(rawData.toString("utf8"));
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "offline" || msg.type === "bye") {
      await cleanup();
      try {
        ws.close(1000, "Agent shutdown");
      } catch {
        // ignore
      }
      return;
    }

    if (msg.type === "heartbeat" || msg.cpu_usage_pct !== undefined || msg.total_memory_mb !== undefined) {
      const payload = msg.payload && typeof msg.payload === "object" ? msg.payload : msg;
      const updated = await recordNodeHeartbeat(nodeId, {
        total_memory_mb: payload.total_memory_mb,
        free_memory_mb: payload.free_memory_mb,
        total_disk_mb: payload.total_disk_mb,
        free_disk_mb: payload.free_disk_mb,
        total_cpu_cores: payload.total_cpu_cores,
        cpu_usage_pct: payload.cpu_usage_pct,
        uptime_sec: payload.uptime_sec,
        hostname: payload.hostname,
        agent_version: payload.agent_version,
        os_info: payload.os_info,
        reported_ip: payload.reported_ip || clientIp,
        connection_mode: "websocket",
      }).catch(() => null);

      try {
        ws.send(
          JSON.stringify({
            type: "ack",
            status: updated?.status || "online",
            last_heartbeat_at: updated?.last_heartbeat_at || new Date().toISOString(),
          })
        );
      } catch {
        // ignore
      }
    }
  });

  ws.on("close", () => {
    void cleanup();
  });

  ws.on("error", () => {
    void cleanup();
  });
}
