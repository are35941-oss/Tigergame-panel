import axios, { AxiosInstance } from "axios";
import { NodeRecord } from "../../utils/nodeScheduler.js";
import { getNodeById, resolveDaemonCredentials } from "./nodeStore.js";

export class NodeOfflineError extends Error {
  public readonly statusCode = 503;
  public readonly code = "NODE_OFFLINE";
  constructor(nodeName: string, reason?: string) {
    super(
      reason
        ? `Node '${nodeName}' is offline or unreachable (${reason}).`
        : `Node '${nodeName}' is currently offline or in maintenance mode.`
    );
    this.name = "NodeOfflineError";
  }
}

export class NodeRequestError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.statusCode = statusCode;
    this.name = "NodeRequestError";
  }
}

export interface DaemonHealthPayload {
  status: "healthy";
  os: string;
  hostname: string;
  cpuCores: number;
  cpuUsagePct: number;
  totalMemoryMb: number;
  freeMemoryMb: number;
  totalDiskMb: number;
  freeDiskMb: number;
  runningServers: number;
  uptimeSeconds: number;
}

function createClient(node: NodeRecord, timeoutMs = 8000): AxiosInstance {
  const { baseUrl, token } = resolveDaemonCredentials(node);
  return axios.create({
    baseURL: baseUrl,
    timeout: timeoutMs,
    proxy: false,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
}

function wrapDaemonError(node: NodeRecord, err: any): never {
  if (
    err?.code === "ECONNREFUSED" ||
    err?.code === "ETIMEDOUT" ||
    err?.code === "ECONNABORTED" ||
    err?.code === "ENOTFOUND" ||
    err?.code === "EHOSTUNREACH" ||
    err?.code === "ENETUNREACH" ||
    err?.code === "ECONNRESET" ||
    err?.code === "ERR_NETWORK"
  ) {
    throw new NodeOfflineError(node.name, err.code);
  }
  const status = err?.response?.status || 502;
  const msg = err?.response?.data?.error || err?.message || "Node daemon request failed";
  throw new NodeRequestError(msg, status);
}

export async function requireOnlineRemoteNode(nodeId: string): Promise<NodeRecord> {
  const node = await getNodeById(nodeId);
  if (!node) {
    throw new NodeOfflineError(nodeId, "Node record not found");
  }
  if (node.status !== "online") {
    throw new NodeOfflineError(node.name, `status=${node.status}`);
  }
  return node;
}

export const nodeDaemonClient = {
  async getHealth(node: NodeRecord): Promise<DaemonHealthPayload> {
    try {
      const client = createClient(node, 4500);
      const res = await client.get<DaemonHealthPayload>("/health");
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async createServer(node: NodeRecord, payload: {
    id: string;
    name: string;
    port: number;
    ramMb: number;
    cpuLimitPct: number;
    diskMb: number;
    type: string;
    version: string;
    javaVersion?: string;
    runtimeType?: string;
  }) {
    try {
      const client = createClient(node, 60_000);
      const res = await client.post("/servers", payload);
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async deleteServer(node: NodeRecord, serverId: string) {
    try {
      const client = createClient(node, 15_000);
      const res = await client.delete(`/servers/${encodeURIComponent(serverId)}`);
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async sendPower(node: NodeRecord, serverId: string, action: "start" | "stop" | "restart" | "kill") {
    try {
      const client = createClient(node, 20_000);
      const res = await client.post(`/servers/${encodeURIComponent(serverId)}/power`, { action });
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async sendCommand(node: NodeRecord, serverId: string, command: string) {
    try {
      const client = createClient(node, 8000);
      const res = await client.post(`/servers/${encodeURIComponent(serverId)}/command`, { command });
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async getServerStats(node: NodeRecord, serverId: string) {
    try {
      const client = createClient(node, 5000);
      const res = await client.get(`/servers/${encodeURIComponent(serverId)}/stats`);
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async getServerLogs(node: NodeRecord, serverId: string): Promise<string> {
    try {
      const client = createClient(node, 6000);
      const res = await client.get<{ logs: string }>(`/servers/${encodeURIComponent(serverId)}/logs`);
      return res.data?.logs || "";
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async listOrReadFiles(node: NodeRecord, serverId: string, dirPath: string) {
    try {
      const client = createClient(node, 8000);
      const res = await client.get(`/servers/${encodeURIComponent(serverId)}/files`, {
        params: { path: dirPath },
      });
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async writeFile(node: NodeRecord, serverId: string, filePath: string, content: string) {
    try {
      const client = createClient(node, 10_000);
      const res = await client.post(`/servers/${encodeURIComponent(serverId)}/files/write`, {
        path: filePath,
        content,
      });
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async uploadFile(
    node: NodeRecord,
    serverId: string,
    dirPath: string,
    fileName: string,
    contentBase64: string
  ) {
    try {
      const client = createClient(node, 30_000);
      const res = await client.post(`/servers/${encodeURIComponent(serverId)}/files/upload`, {
        path: dirPath,
        fileName,
        contentBase64,
      });
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async downloadFile(node: NodeRecord, serverId: string, filePath: string) {
    try {
      const client = createClient(node, 30_000);
      const res = await client.get(`/servers/${encodeURIComponent(serverId)}/files/download`, {
        params: { path: filePath },
        responseType: "arraybuffer",
      });
      return res;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },

  async deleteFiles(node: NodeRecord, serverId: string, paths: string[]) {
    try {
      const client = createClient(node, 10_000);
      const res = await client.delete(`/servers/${encodeURIComponent(serverId)}/files`, {
        data: { paths },
      });
      return res.data;
    } catch (err: any) {
      wrapDaemonError(node, err);
    }
  },
};
