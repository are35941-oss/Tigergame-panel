import React, { useState, useEffect, useMemo } from "react";
import {
  Server, Plus, X, ServerCrash, CheckCircle2, ShieldAlert, Cpu, HardDrive,
  Network, Activity, Clock, MapPin, Key, Trash2, Edit3, RefreshCw, Wrench,
  Copy, Check, Terminal, Layers
} from "lucide-react";
import axios from "axios";
import { useDashboardData } from "../hooks/useDashboardData";
import { useAuth } from "../context/AuthContext";

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function formatMb(mb: number) {
  if (!mb || mb <= 0) return "0 MB";
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.round(mb)} MB`;
}

function formatUptime(seconds: number) {
  if (!seconds) return "0m";
  const d = Math.floor(seconds / (3600 * 24));
  const h = Math.floor((seconds % (3600 * 24)) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function formatRelativeHeartbeat(iso: string | null | undefined) {
  if (!iso) return "Never";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  return `${Math.floor(diffSec / 3600)}h ago`;
}

function LocalNodeDashboard({
  node,
  onManageAllocations,
}: {
  node: any;
  onManageAllocations: (node: any) => void;
}) {
  const { stats, state } = useDashboardData();

  const loading = state === "loading" && !stats;
  const isOnline = Boolean(stats);

  const cpuPercent = stats?.cpuUsage ?? 0;
  const cpuCores = stats?.cores ?? node.total_cpu_cores ?? 0;
  const ramTotal = stats?.totalMemory ?? (node.total_memory_mb * 1024 * 1024);
  const ramFree = stats?.freeMemory ?? 0;
  const ramUsed = Math.max(0, ramTotal - ramFree);
  const ramPercent = stats?.ramUsage ?? 0;
  const diskTotal = stats?.diskTotal ?? (node.total_disk_mb * 1024 * 1024);
  const diskUsed = stats?.diskUsed ?? 0;
  const diskPercent = stats?.diskUsage ?? 0;
  const netIn = stats?.netIn ?? 0;
  const netOut = stats?.netOut ?? 0;

  const uptime = stats?.uptime ? formatUptime(stats.uptime) : "N/A";
  const statusStr = loading ? "STARTING" : isOnline ? "ONLINE" : "OFFLINE";
  const statusColor = loading
    ? "text-amber-300 bg-amber-500/10 border-amber-400/30"
    : isOnline
    ? "text-emerald-300 bg-emerald-500/10 border-emerald-400/30"
    : "text-red-400 bg-red-500/10 border-red-400/30";
  const dotColor = loading ? "bg-amber-400" : isOnline ? "bg-emerald-400" : "bg-red-400";

  return (
    <div className="rounded-2xl border border-cyan-500/25 bg-[#071422]/85 shadow-xl col-span-full overflow-hidden relative">
      <div className="absolute inset-0 bg-gradient-to-br from-blue-500/8 via-cyan-500/5 to-amber-500/5 pointer-events-none" />
      <div className="p-6 md:p-7 relative z-10">
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-cyan-500/10 rounded-xl text-cyan-300 border border-cyan-400/30 shadow-[0_0_18px_rgba(34,211,238,0.16)]">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-xl font-bold text-white">{node.name}</h3>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-400/30">
                  Controller
                </span>
              </div>
              <p className="text-xs font-mono text-cyan-200/70 mt-0.5">
                {node.fqdn_or_ip}:{node.daemon_port} • {node.location} • {node.freeAllocationCount}/{node.allocationCount} ports free
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onManageAllocations(node)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/30 bg-[#040b14]/80 hover:border-amber-400/50 text-cyan-200 hover:text-amber-300 text-xs font-mono transition-colors"
            >
              <Network className="w-3.5 h-3.5" />
              Allocations ({node.allocationCount || 0})
            </button>

            <span className={`flex items-center px-3 py-1.5 rounded-full text-xs font-mono font-bold border ${statusColor}`}>
              <span className={`w-2 h-2 rounded-full mr-2 ${dotColor} ${isOnline ? "animate-pulse" : ""}`} />
              {statusStr}
            </span>

            <div className="flex items-center text-xs font-mono font-semibold bg-[#040b14]/80 px-3 py-1.5 rounded-full border border-cyan-500/20 text-cyan-100">
              <Clock className="w-3.5 h-3.5 mr-1.5 text-amber-300" />
              {uptime}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#040d18]/90 rounded-xl p-4 border border-cyan-500/20">
            <div className="flex items-center justify-between mb-2.5">
              <span className="flex items-center text-[11px] font-mono font-bold text-cyan-300/80 tracking-widest uppercase">
                <Cpu className="w-3.5 h-3.5 mr-1.5 text-blue-400" /> CPU
              </span>
              <span className="text-sm font-bold text-white">{cpuPercent}%</span>
            </div>
            <div className="w-full bg-[#0c2136] rounded-full h-2 mb-3 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(cpuPercent, 100)}%` }} />
            </div>
            <div className="text-[11px] font-mono text-cyan-200/60 flex justify-between">
              <span>{cpuCores} Cores</span>
              <span>{cpuPercent}% Load</span>
            </div>
          </div>

          <div className="bg-[#040d18]/90 rounded-xl p-4 border border-cyan-500/20">
            <div className="flex items-center justify-between mb-2.5">
              <span className="flex items-center text-[11px] font-mono font-bold text-cyan-300/80 tracking-widest uppercase">
                <Activity className="w-3.5 h-3.5 mr-1.5 text-emerald-400" /> MEMORY
              </span>
              <span className="text-sm font-bold text-white">{ramPercent}%</span>
            </div>
            <div className="w-full bg-[#0c2136] rounded-full h-2 mb-3 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(ramPercent, 100)}%` }} />
            </div>
            <div className="text-[11px] font-mono text-cyan-200/60 flex justify-between">
              <span>{formatBytes(ramUsed)}</span>
              <span>{formatBytes(ramTotal)}</span>
            </div>
          </div>

          <div className="bg-[#040d18]/90 rounded-xl p-4 border border-cyan-500/20">
            <div className="flex items-center justify-between mb-2.5">
              <span className="flex items-center text-[11px] font-mono font-bold text-cyan-300/80 tracking-widest uppercase">
                <HardDrive className="w-3.5 h-3.5 mr-1.5 text-amber-400" /> DISK
              </span>
              <span className="text-sm font-bold text-white">{diskPercent}%</span>
            </div>
            <div className="w-full bg-[#0c2136] rounded-full h-2 mb-3 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 rounded-full transition-all duration-700" style={{ width: `${Math.min(diskPercent, 100)}%` }} />
            </div>
            <div className="text-[11px] font-mono text-cyan-200/60 flex justify-between">
              <span>{formatBytes(diskUsed)}</span>
              <span>{formatBytes(diskTotal)}</span>
            </div>
          </div>

          <div className="bg-[#040d18]/90 rounded-xl p-4 border border-cyan-500/20 flex flex-col justify-between">
            <span className="flex items-center text-[11px] font-mono font-bold text-cyan-300/80 tracking-widest uppercase mb-2">
              <Network className="w-3.5 h-3.5 mr-1.5 text-cyan-400" /> NETWORK
            </span>
            <div className="space-y-1.5">
              <div className="flex justify-between items-center bg-[#071422] rounded px-2.5 py-1.5 border border-cyan-500/15 text-xs">
                <span className="text-cyan-200/70">↓ In</span>
                <span className="font-mono text-blue-300">{formatBytes(netIn)}</span>
              </div>
              <div className="flex justify-between items-center bg-[#071422] rounded px-2.5 py-1.5 border border-cyan-500/15 text-xs">
                <span className="text-cyan-200/70">↑ Out</span>
                <span className="font-mono text-emerald-300">{formatBytes(netOut)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Nodes() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user?.role === "owner";

  const [nodes, setNodes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Add/Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingNode, setEditingNode] = useState<any | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    fqdn_or_ip: "",
    daemon_port: 8080,
    use_ssl: false,
    total_memory_mb: 16384,
    total_disk_mb: 102400,
    total_cpu_cores: 8,
    location: "eu-west",
    defaultPortRangeStart: 25565,
    defaultPortRangeEnd: 25575,
  });

  // Setup Token Modal
  const [tokenModal, setTokenModal] = useState<{
    nodeName: string;
    setupToken: string;
    snippet: string;
    agentEnvSnippet?: string;
    oneLineCommand?: string;
    remoteOneLineCommand?: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Allocations Modal
  const [allocModalNode, setAllocModalNode] = useState<any | null>(null);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [allocForm, setAllocForm] = useState({ ip: "0.0.0.0", startPort: 25565, endPort: 25570 });
  const [allocBusy, setAllocBusy] = useState(false);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [pingingId, setPingingId] = useState<string | null>(null);

  const fetchNodes = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await axios.get("/api/nodes");
      setNodes(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load nodes");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchNodes();
    const iv = setInterval(() => fetchNodes(true), 5000);
    return () => clearInterval(iv);
  }, []);

  const summary = useMemo(() => {
    const online = nodes.filter((n) => n.status === "online").length;
    const totalFreePorts = nodes.reduce((acc, n) => acc + (n.freeAllocationCount || 0), 0);
    const totalRamMb = nodes.reduce((acc, n) => acc + (n.total_memory_mb || 0), 0);
    return { total: nodes.length, online, totalFreePorts, totalRamMb };
  }, [nodes]);

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const openAddModal = () => {
    setEditingNode(null);
    setFormData({
      name: "",
      fqdn_or_ip: "",
      daemon_port: 8080,
      use_ssl: false,
      total_memory_mb: 16384,
      total_disk_mb: 102400,
      total_cpu_cores: 8,
      location: "eu-west",
      defaultPortRangeStart: 25565,
      defaultPortRangeEnd: 25575,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (node: any) => {
    setEditingNode(node);
    setFormData({
      name: node.name || "",
      fqdn_or_ip: node.fqdn_or_ip === "auto" || node.fqdn_or_ip === "pending" ? "" : (node.fqdn_or_ip || ""),
      daemon_port: node.daemon_port || 8080,
      use_ssl: Boolean(node.use_ssl),
      total_memory_mb: node.total_memory_mb || 8192,
      total_disk_mb: node.total_disk_mb || 51200,
      total_cpu_cores: node.total_cpu_cores || 4,
      location: node.location || "Global",
      defaultPortRangeStart: 25565,
      defaultPortRangeEnd: 25565,
    });
    setIsModalOpen(true);
  };

  const handleSaveNode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const payload = {
      ...formData,
      fqdn_or_ip: formData.fqdn_or_ip.trim() || "auto",
    };
    try {
      if (editingNode) {
        await axios.put(`/api/nodes/${editingNode.id}`, payload);
        setNotice(`Node '${formData.name}' updated.`);
        setIsModalOpen(false);
      } else {
        const res = await axios.post("/api/nodes", payload);
        setIsModalOpen(false);
        setTokenModal({
          nodeName: res.data.node?.name || formData.name,
          setupToken: res.data.setupToken,
          snippet: res.data.daemonEnvSnippet,
          agentEnvSnippet: res.data.agentEnvSnippet,
          oneLineCommand: res.data.oneLineCommand,
          remoteOneLineCommand: res.data.remoteOneLineCommand,
        });
      }
      await fetchNodes();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to save node configuration");
    }
  };

  const handleRegenerateToken = async (node: any) => {
    setError("");
    try {
      const res = await axios.post(`/api/nodes/${node.id}/token`);
      setTokenModal({
        nodeName: node.name,
        setupToken: res.data.setupToken,
        snippet: res.data.daemonEnvSnippet,
        agentEnvSnippet: res.data.agentEnvSnippet,
        oneLineCommand: res.data.oneLineCommand,
        remoteOneLineCommand: res.data.remoteOneLineCommand,
      });
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to rotate daemon token");
    }
  };

  const handlePingNode = async (node: any) => {
    setPingingId(node.id);
    setError("");
    try {
      const res = await axios.get(`/api/nodes/${node.id}/health`);
      setNotice(`Heartbeat from '${node.name}': ${res.data.status} (${res.data.nodeStatus})`);
      await fetchNodes(true);
    } catch (err: any) {
      setError(err.response?.data?.error || `Node '${node.name}' is unreachable.`);
      await fetchNodes(true);
    } finally {
      setPingingId(null);
    }
  };

  const handleToggleMaintenance = async (node: any) => {
    setError("");
    try {
      const nextStatus = node.status === "maintenance" ? "offline" : "maintenance";
      await axios.put(`/api/nodes/${node.id}`, { status: nextStatus });
      setNotice(`Node '${node.name}' set to ${nextStatus}.`);
      await fetchNodes(true);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to update node maintenance status");
    }
  };

  const confirmDeleteNode = async () => {
    if (!deleteTarget) return;
    setError("");
    try {
      await axios.delete(`/api/nodes/${deleteTarget.id}`);
      setNotice(`Node '${deleteTarget.name}' deleted.`);
      setDeleteTarget(null);
      await fetchNodes();
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to delete node");
      setDeleteTarget(null);
    }
  };

  const openAllocationsModal = async (node: any) => {
    setAllocModalNode(node);
    setAllocForm({
      ip: node.fqdn_or_ip || "0.0.0.0",
      startPort: 25565,
      endPort: 25570,
    });
    try {
      const res = await axios.get(`/api/nodes/${node.id}/allocations`);
      setAllocations(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to load allocations");
    }
  };

  const handleAddAllocations = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocModalNode) return;
    setAllocBusy(true);
    setError("");
    try {
      const res = await axios.post(`/api/nodes/${allocModalNode.id}/allocations`, allocForm);
      const listRes = await axios.get(`/api/nodes/${allocModalNode.id}/allocations`);
      setAllocations(Array.isArray(listRes.data) ? listRes.data : []);
      setNotice(
        `Added ${res.data.created?.length || 0} port allocation(s)${
          res.data.skipped?.length ? ` (${res.data.skipped.length} already existed)` : ""
        }.`
      );
      await fetchNodes(true);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to add port allocations");
    } finally {
      setAllocBusy(false);
    }
  };

  const handleDeleteAllocation = async (allocId: string) => {
    if (!allocModalNode) return;
    try {
      await axios.delete(`/api/nodes/${allocModalNode.id}/allocations/${allocId}`);
      setAllocations((prev) => prev.filter((a) => a.id !== allocId));
      await fetchNodes(true);
    } catch (err: any) {
      setError(err.response?.data?.error || "Failed to delete allocation");
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-cyan-300 mb-1.5">
            Distributed Infrastructure
          </p>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-white via-cyan-200 to-amber-300 bg-clip-text text-transparent">
            Cluster Nodes & Allocations
          </h1>
          <p className="mt-1 text-sm text-cyan-100/70">
            Manage remote daemon agents, monitor live telemetry, and prevent port collisions.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openAddModal}
            className="flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 hover:from-blue-500 hover:via-cyan-400 hover:to-emerald-400 border border-amber-400/35 px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-cyan-500/20 transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4 text-amber-200" /> Add Remote Node
          </button>
        )}
      </div>

      {/* Cluster Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-7">
        <div className="rounded-xl border border-cyan-500/20 bg-[#071422]/85 p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-cyan-300/75">Total Nodes</div>
          <div className="text-2xl font-bold text-white mt-1">{summary.total}</div>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-[#071422]/85 p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-300/80">Online Nodes</div>
          <div className="text-2xl font-bold text-emerald-300 mt-1">{summary.online}</div>
        </div>
        <div className="rounded-xl border border-blue-500/25 bg-[#071422]/85 p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-blue-300/80">Cluster RAM</div>
          <div className="text-2xl font-bold text-blue-200 mt-1">{formatMb(summary.totalRamMb)}</div>
        </div>
        <div className="rounded-xl border border-amber-400/25 bg-[#071422]/85 p-4">
          <div className="text-[11px] font-mono uppercase tracking-wider text-amber-300/85">Free Port Slots</div>
          <div className="text-2xl font-bold text-amber-300 mt-1">{summary.totalFreePorts}</div>
        </div>
      </div>

      {error && (
        <div className="mb-5 rounded-xl bg-red-500/10 border border-red-400/30 px-4 py-3 text-red-300 flex items-center justify-between text-sm">
          <span className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError("")} className="text-red-200 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="mb-5 rounded-xl bg-emerald-500/10 border border-emerald-400/30 px-4 py-3 text-emerald-200 flex items-center justify-between text-sm">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice("")} className="text-emerald-200 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 font-mono text-sm text-cyan-300">Loading cluster nodes...</div>
      ) : nodes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center border border-dashed border-cyan-500/25 rounded-2xl bg-[#071422]/60">
          <ServerCrash className="h-12 w-12 text-cyan-400 mb-3" />
          <h3 className="text-lg font-semibold text-white">No nodes configured</h3>
          <p className="text-sm text-cyan-200/70 mt-1 max-w-md">
            Connect a remote tigergp Node Daemon to distribute Minecraft servers across multiple machines.
          </p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {nodes.map((node: any) => {
            if (node.isLocal) {
              return (
                <LocalNodeDashboard
                  key={node.id}
                  node={node}
                  onManageAllocations={openAllocationsModal}
                />
              );
            }

            const statusBadge =
              node.status === "online"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                : node.status === "maintenance"
                ? "bg-amber-500/15 text-amber-300 border-amber-400/35"
                : "bg-red-500/15 text-red-300 border-red-400/30";

            const ramUsedMb =
              typeof node.free_memory_mb === "number"
                ? Math.max(0, node.total_memory_mb - node.free_memory_mb)
                : 0;
            const ramPct = node.total_memory_mb > 0 ? Math.min(100, Math.round((ramUsedMb / node.total_memory_mb) * 100)) : 0;

            const diskUsedMb =
              typeof node.free_disk_mb === "number"
                ? Math.max(0, node.total_disk_mb - node.free_disk_mb)
                : 0;
            const diskPct = node.total_disk_mb > 0 ? Math.min(100, Math.round((diskUsedMb / node.total_disk_mb) * 100)) : 0;

            return (
              <div
                key={node.id}
                className="rounded-2xl border border-cyan-500/25 bg-[#071422]/90 p-6 shadow-lg flex flex-col justify-between hover:border-cyan-400/45 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2.5 bg-blue-500/15 rounded-xl text-cyan-300 border border-cyan-400/25 shrink-0">
                        <Server className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-white truncate">{node.name}</h3>
                        <p className="text-xs font-mono tabular-nums text-cyan-200/70 truncate">
                          {!node.fqdn_or_ip || node.fqdn_or_ip === "auto" || node.fqdn_or_ip === "pending"
                            ? "Outbound Agent (Auto-IP)"
                            : node.connection_mode === "websocket" || node.connection_mode === "http"
                            ? `${node.fqdn_or_ip} · ${node.connection_mode.toUpperCase()}`
                            : `${node.use_ssl ? "https://" : "http://"}${node.fqdn_or_ip}:${node.daemon_port}`}
                        </p>
                      </div>
                    </div>
                    <span className={`flex items-center px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border uppercase shrink-0 ${statusBadge}`}>
                      {node.status}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-cyan-100/75 mb-4">
                    <span>{node.location || "Global"}</span>
                    <span aria-hidden="true">·</span>
                    <span>Ping: {formatRelativeHeartbeat(node.last_heartbeat_at)}</span>
                    {typeof node.uptime_sec === "number" && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Up: {formatUptime(node.uptime_sec)}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{node.freeAllocationCount}/{node.allocationCount} ports free</span>
                  </div>

                  {(node.os_info || node.node_hostname) && (
                    <p className="text-[11px] font-mono text-cyan-300/65 mb-4 truncate">
                      {[node.node_hostname && `Host: ${node.node_hostname}`, node.os_info && `OS: ${node.os_info}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}

                  <div className="grid grid-cols-3 gap-3 mb-5">
                    <div className="bg-[#040d18] rounded-xl p-3 border border-cyan-500/15">
                      <div className="text-[10px] font-mono text-cyan-300/70 uppercase">Memory</div>
                      <div className="font-bold text-sm text-white font-mono tabular-nums mt-0.5">{formatMb(node.total_memory_mb)}</div>
                      <div className="text-[11px] font-mono tabular-nums text-emerald-300/80 mt-0.5">
                        {typeof node.free_memory_mb === "number" ? `${formatMb(ramUsedMb)} used` : "Allocated"}
                      </div>
                      <div className="w-full bg-[#0c2136] h-1.5 rounded-full mt-2 overflow-hidden">
                        <div className="h-full bg-emerald-400" style={{ width: `${ramPct}%` }} />
                      </div>
                    </div>
                    <div className="bg-[#040d18] rounded-xl p-3 border border-cyan-500/15">
                      <div className="text-[10px] font-mono text-cyan-300/70 uppercase">Disk</div>
                      <div className="font-bold text-sm text-white font-mono tabular-nums mt-0.5">{formatMb(node.total_disk_mb)}</div>
                      <div className="text-[11px] font-mono tabular-nums text-amber-300/80 mt-0.5">
                        {typeof node.free_disk_mb === "number" ? `${formatMb(diskUsedMb)} used` : "Pool"}
                      </div>
                      <div className="w-full bg-[#0c2136] h-1.5 rounded-full mt-2 overflow-hidden">
                        <div className="h-full bg-amber-400" style={{ width: `${diskPct}%` }} />
                      </div>
                    </div>
                    <div className="bg-[#040d18] rounded-xl p-3 border border-cyan-500/15">
                      <div className="text-[10px] font-mono text-cyan-300/70 uppercase">CPU</div>
                      <div className="font-bold text-sm text-white font-mono tabular-nums mt-0.5">{node.total_cpu_cores} Cores</div>
                      <div className="text-[11px] font-mono tabular-nums text-blue-300 mt-1.5">
                        {typeof node.cpu_usage_pct === "number" ? `${node.cpu_usage_pct}% load` : "Idle"}
                      </div>
                    </div>
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-cyan-500/15">
                    <button
                      type="button"
                      onClick={() => handlePingNode(node)}
                      disabled={pingingId === node.id}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#040d18] border border-cyan-500/25 hover:border-cyan-400 text-xs font-mono text-cyan-200 transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${pingingId === node.id ? "animate-spin" : ""}`} />
                      Ping
                    </button>
                    <button
                      type="button"
                      onClick={() => openAllocationsModal(node)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#040d18] border border-cyan-500/25 hover:border-emerald-400 text-xs font-mono text-emerald-300 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Ports
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRegenerateToken(node)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#040d18] border border-cyan-500/25 hover:border-amber-400 text-xs font-mono text-amber-300 transition-colors cursor-pointer"
                    >
                      <Key className="w-3.5 h-3.5" />
                      Connect / Install
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleMaintenance(node)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#040d18] border border-cyan-500/25 hover:border-amber-400 text-xs font-mono text-cyan-100 transition-colors cursor-pointer"
                      title="Toggle Maintenance Mode"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      {node.status === "maintenance" ? "Exit Maint." : "Maint."}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(node)}
                      aria-label={`Edit ${node.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040d18] border border-cyan-500/25 hover:border-blue-400 text-xs font-mono text-blue-300 transition-colors cursor-pointer ml-auto"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(node)}
                      aria-label={`Delete ${node.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#040d18] border border-red-500/25 hover:border-red-400 text-xs font-mono text-red-300 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Remote Node Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-cyan-500/30 bg-[#071422] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-cyan-500/20 px-6 py-4 bg-[#040e1a]">
              <h2 className="text-lg font-bold text-white">
                {editingNode ? `Edit Node: ${editingNode.name}` : "Add Remote Daemon Node"}
              </h2>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-cyan-300 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveNode} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-mono uppercase text-cyan-300/80">Node Name</label>
                  <input
                    required
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full rounded-xl border border-cyan-500/25 bg-[#040b14] px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                    placeholder="EU-West-01"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono uppercase text-cyan-300/80">Location / Region</label>
                  <input
                    required
                    type="text"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className="w-full rounded-xl border border-cyan-500/25 bg-[#040b14] px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
                    placeholder="eu-west"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-mono uppercase text-cyan-300/80">
                    FQDN or Public IP <span className="text-emerald-300/80 normal-case">(Optional — Auto for Agent)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.fqdn_or_ip}
                    onChange={(e) => setFormData({ ...formData, fqdn_or_ip: e.target.value })}
                    className="w-full rounded-xl border border-cyan-500/25 bg-[#040b14] px-3.5 py-2.5 text-sm text-white font-mono focus:border-amber-400 focus:outline-none"
                    placeholder="Leave blank for outbound node-agent.js"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono uppercase text-cyan-300/80">Daemon Port</label>
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    value={formData.daemon_port}
                    onChange={(e) => setFormData({ ...formData, daemon_port: Number(e.target.value) })}
                    className="w-full rounded-xl border border-cyan-500/25 bg-[#040b14] px-3.5 py-2.5 text-sm text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-mono uppercase text-cyan-300/80">Memory (MB)</label>
                  <input
                    required
                    type="number"
                    min={512}
                    value={formData.total_memory_mb}
                    onChange={(e) => setFormData({ ...formData, total_memory_mb: Number(e.target.value) })}
                    className="w-full rounded-xl border border-cyan-500/25 bg-[#040b14] px-3 py-2 text-sm text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono uppercase text-cyan-300/80">Disk (MB)</label>
                  <input
                    required
                    type="number"
                    min={1024}
                    value={formData.total_disk_mb}
                    onChange={(e) => setFormData({ ...formData, total_disk_mb: Number(e.target.value) })}
                    className="w-full rounded-xl border border-cyan-500/25 bg-[#040b14] px-3 py-2 text-sm text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-mono uppercase text-cyan-300/80">CPU Cores</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={formData.total_cpu_cores}
                    onChange={(e) => setFormData({ ...formData, total_cpu_cores: Number(e.target.value) })}
                    className="w-full rounded-xl border border-cyan-500/25 bg-[#040b14] px-3 py-2 text-sm text-white font-mono focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>

              {!editingNode && (
                <div className="rounded-xl border border-cyan-500/20 bg-[#040d18] p-3.5">
                  <div className="text-xs font-mono uppercase text-amber-300 mb-2">Initial Port Pool (Optional)</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-mono text-cyan-200/70">Start Port</label>
                      <input
                        type="number"
                        value={formData.defaultPortRangeStart}
                        onChange={(e) => setFormData({ ...formData, defaultPortRangeStart: Number(e.target.value) })}
                        className="w-full mt-1 rounded-lg border border-cyan-500/20 bg-[#071422] px-3 py-1.5 text-sm text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-mono text-cyan-200/70">End Port</label>
                      <input
                        type="number"
                        value={formData.defaultPortRangeEnd}
                        onChange={(e) => setFormData({ ...formData, defaultPortRangeEnd: Number(e.target.value) })}
                        className="w-full mt-1 rounded-lg border border-cyan-500/20 bg-[#071422] px-3 py-1.5 text-sm text-white font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formData.use_ssl}
                  onChange={(e) => setFormData({ ...formData, use_ssl: e.target.checked })}
                  className="rounded border-cyan-500/30 bg-[#040b14]"
                />
                <span className="text-sm text-cyan-100">Use HTTPS / WSS TLS for Daemon communication</span>
              </label>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-cyan-500/25 text-sm text-cyan-200 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 text-sm font-bold text-white border border-amber-400/35 cursor-pointer"
                >
                  {editingNode ? "Save Changes" : "Create Node & Generate Token"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* One-Time Node Token & One-Line Launch Command Modal */}
      {tokenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-amber-400/40 bg-[#071422] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-cyan-500/20 px-6 py-4 bg-[#040e1a]">
              <div className="flex items-center gap-2.5">
                <Key className="w-5 h-5 text-amber-300" />
                <h2 className="text-lg font-bold text-white">Connect & Install Node — {tokenModal.nodeName}</h2>
              </div>
              <button type="button" onClick={() => setTokenModal(null)} className="text-cyan-300 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3.5 text-xs text-amber-200">
                Paste this one-line <strong>curl</strong> command (via GitHub <code>install.sh</code>) on any fresh Linux VPS. It auto-installs Node.js, configures the background agent service, and brings the node <strong>Online</strong> automatically.
              </div>

              {tokenModal.remoteOneLineCommand && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-mono uppercase text-emerald-300 flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5" /> One-Line VPS Auto-Install Command (GitHub install.sh → Online)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("remoteCmd", tokenModal.remoteOneLineCommand!)}
                      className="inline-flex items-center gap-1 text-xs font-mono text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      {copiedField === "remoteCmd" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedField === "remoteCmd" ? "Copied" : "Copy Command"}
                    </button>
                  </div>
                  <pre className="rounded-xl bg-[#040b14] border border-emerald-500/30 p-3 font-mono text-xs text-emerald-300 overflow-x-auto whitespace-pre-wrap break-all">
                    {tokenModal.remoteOneLineCommand}
                  </pre>
                </div>
              )}

              {tokenModal.oneLineCommand && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-mono uppercase text-cyan-300 flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5" /> Direct Agent CLI (If node-agent.js Present)
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("localCmd", tokenModal.oneLineCommand!)}
                      className="inline-flex items-center gap-1 text-xs font-mono text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      {copiedField === "localCmd" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedField === "localCmd" ? "Copied" : "Copy CLI"}
                    </button>
                  </div>
                  <pre className="rounded-xl bg-[#040b14] border border-cyan-500/25 p-3 font-mono text-xs text-cyan-100 overflow-x-auto whitespace-pre-wrap break-all">
                    {tokenModal.oneLineCommand}
                  </pre>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-mono uppercase text-cyan-300">NODE_TOKEN</span>
                  <button
                    type="button"
                    onClick={() => copyText("token", tokenModal.setupToken)}
                    className="inline-flex items-center gap-1 text-xs font-mono text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    {copiedField === "token" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === "token" ? "Copied" : "Copy Token"}
                  </button>
                </div>
                <pre className="rounded-xl bg-[#040b14] border border-cyan-500/25 p-3 font-mono text-xs text-amber-300 overflow-x-auto">
                  {tokenModal.setupToken}
                </pre>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-mono uppercase text-cyan-300 flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5" /> .env Configuration (PANEL_URL + NODE_TOKEN)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("snippet", tokenModal.agentEnvSnippet || tokenModal.snippet)}
                    className="inline-flex items-center gap-1 text-xs font-mono text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    {copiedField === "snippet" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedField === "snippet" ? "Copied" : "Copy .env"}
                  </button>
                </div>
                <pre className="rounded-xl bg-[#040b14] border border-cyan-500/25 p-3 font-mono text-xs text-cyan-100 overflow-x-auto whitespace-pre-wrap">
                  {tokenModal.agentEnvSnippet || tokenModal.snippet}
                </pre>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setTokenModal(null)}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 text-sm font-bold text-[#040b14] cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IP & Port Allocations Manager Modal */}
      {allocModalNode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-cyan-500/30 bg-[#071422] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-cyan-500/20 px-6 py-4 bg-[#040e1a]">
              <div>
                <h2 className="text-lg font-bold text-white">IP & Port Allocations — {allocModalNode.name}</h2>
                <p className="text-xs font-mono text-cyan-200/70">Prevents port collisions across servers deployed to this host.</p>
              </div>
              <button type="button" onClick={() => setAllocModalNode(null)} className="text-cyan-300 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {isAdmin && (
                <form onSubmit={handleAddAllocations} className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-[#040d18] p-4 rounded-xl border border-cyan-500/20">
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-mono uppercase text-cyan-300/75">Bind IP</label>
                    <input
                      type="text"
                      required
                      value={allocForm.ip}
                      onChange={(e) => setAllocForm({ ...allocForm, ip: e.target.value })}
                      className="w-full mt-1 rounded-lg border border-cyan-500/25 bg-[#071422] px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-mono uppercase text-cyan-300/75">Start Port</label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={65535}
                      value={allocForm.startPort}
                      onChange={(e) => setAllocForm({ ...allocForm, startPort: Number(e.target.value) })}
                      className="w-full mt-1 rounded-lg border border-cyan-500/25 bg-[#071422] px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-mono uppercase text-cyan-300/75">End Port</label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={65535}
                      value={allocForm.endPort}
                      onChange={(e) => setAllocForm({ ...allocForm, endPort: Number(e.target.value) })}
                      className="w-full mt-1 rounded-lg border border-cyan-500/25 bg-[#071422] px-3 py-2 text-sm text-white font-mono"
                    />
                  </div>
                  <div className="sm:col-span-4 flex justify-end">
                    <button
                      type="submit"
                      disabled={allocBusy}
                      className="px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 text-xs font-bold text-white cursor-pointer"
                    >
                      {allocBusy ? "Adding..." : "Add Port / Range"}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2">
                {allocations.length === 0 ? (
                  <p className="text-center py-8 text-sm font-mono text-cyan-200/60">
                    No port allocations configured on this node yet.
                  </p>
                ) : (
                  allocations.map((alloc) => (
                    <div
                      key={alloc.id}
                      className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#040d18] border border-cyan-500/15 text-sm font-mono"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-white font-semibold">
                          {alloc.ip}:{alloc.port}
                        </span>
                        {alloc.server_id ? (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-blue-500/15 text-blue-300 border border-blue-400/30">
                            ASSIGNED ({alloc.server_id.slice(0, 8)})
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
                            FREE
                          </span>
                        )}
                      </div>
                      {isAdmin && !alloc.server_id && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAllocation(alloc.id)}
                          className="text-red-300 hover:text-red-200 p-1"
                          aria-label={`Remove allocation ${alloc.ip}:${alloc.port}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-red-400/30 bg-[#071422] p-6 shadow-2xl">
            <h3 className="text-lg font-bold text-white mb-2">Delete Node '{deleteTarget.name}'?</h3>
            <p className="text-sm text-cyan-100/75 mb-5">
              This removes the node configuration and all unassigned port allocations from the Panel. Active servers must be removed first.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-cyan-500/25 text-sm text-cyan-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteNode}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-sm font-bold text-white cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
