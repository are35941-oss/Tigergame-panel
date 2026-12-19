import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import {
  Radio,
  Play,
  Square,
  RefreshCw,
  Copy,
  Check,
  AlertTriangle,
  ExternalLink,
  Terminal as TerminalIcon,
  ShieldCheck,
  Loader2,
  Server as ServerIcon,
  Sparkles,
  Crown,
  KeyRound,
} from "lucide-react";
import {
  getPinggyCommandPreview,
  PINGGY_PROTOCOLS,
  PINGGY_REGIONS,
  PINGGY_TIERS,
  type PinggyProtocol,
  type PinggyRegion,
  type PinggyTier,
} from "../utils/pinggy";

interface PinggyStatusResponse {
  serverId: string;
  status: "stopped" | "starting" | "running" | "error";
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
  usingToken?: boolean;
}

export default function PinggyTunnel({
  serverId,
  defaultPort,
}: {
  serverId: string;
  defaultPort?: number;
}) {
  const [info, setInfo] = useState<PinggyStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [tier, setTier] = useState<PinggyTier>("free");
  const [protocol, setProtocol] = useState<PinggyProtocol>("tcp");
  const [region, setRegion] = useState<PinggyRegion>("a");
  const [localPort, setLocalPort] = useState<string>(String(defaultPort || 25565));
  const [tunnelToken, setTunnelToken] = useState("");
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const initializedRef = useRef(false);

  const fetchStatus = async () => {
    try {
      const res = await axios.get<PinggyStatusResponse>(`/api/servers/${serverId}/pinggy`);
      setInfo(res.data);
      if (!initializedRef.current) {
        setTier(res.data.tier || "free");
        setProtocol(res.data.protocol || "tcp");
        setRegion(res.data.region || "a");
        if (res.data.localPort) {
          setLocalPort(String(res.data.localPort));
        }
        initializedRef.current = true;
      }
    } catch (err: any) {
      setActionError(err?.response?.data?.error || "Failed to fetch Pinggy tunnel status.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    initializedRef.current = false;
    setLoading(true);
    fetchStatus();
  }, [serverId]);

  useEffect(() => {
    const intervalMs = info?.status === "starting" || info?.status === "running" ? 2500 : 8000;
    const timer = setInterval(fetchStatus, intervalMs);
    return () => clearInterval(timer);
  }, [serverId, info?.status]);

  const handleStart = async (isRestart = false) => {
    const portNum = Number(localPort);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setActionError("Target port must be an integer between 1 and 65535.");
      return;
    }

    setIsProcessing(true);
    setActionError(null);
    try {
      const endpoint = isRestart
        ? `/api/servers/${serverId}/pinggy/restart`
        : `/api/servers/${serverId}/pinggy/start`;
      const res = await axios.post<PinggyStatusResponse>(endpoint, {
        localPort: portNum,
        protocol,
        region,
        tier,
        token: tier === "pro" ? tunnelToken.trim() || undefined : undefined,
      });
      setInfo(res.data);
      setTunnelToken("");
    } catch (err: any) {
      setActionError(err?.response?.data?.error || "Failed to launch Pinggy tunnel.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleStop = async () => {
    setIsProcessing(true);
    setActionError(null);
    try {
      const res = await axios.post<PinggyStatusResponse>(`/api/servers/${serverId}/pinggy/stop`);
      setInfo(res.data);
    } catch (err: any) {
      setActionError(err?.response?.data?.error || "Failed to stop Pinggy tunnel.");
    } finally {
      setIsProcessing(false);
    }
  };

  const copyText = (text: string, which: "addr" | "url" | "cmd") => {
    navigator.clipboard.writeText(text);
    if (which === "addr") {
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 2000);
    } else if (which === "cmd") {
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } else {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  const status = info?.status || "stopped";
  const isActive = status === "starting" || status === "running";
  const parsedPortNum = Number(localPort);
  const commandPreview = getPinggyCommandPreview({
    localPort: Number.isInteger(parsedPortNum) && parsedPortNum >= 1 && parsedPortNum <= 65535 ? parsedPortNum : 25565,
    protocol,
    region,
    tier,
    hasToken: tier === "pro" && Boolean(tunnelToken.trim() || info?.hasEnvToken),
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-4 sm:p-6 h-full overflow-y-auto custom-scrollbar"
    >
      <div className="max-w-4xl mx-auto space-y-6 pb-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2.5">
              <Radio className="w-6 h-6 text-cyan-400" />
              <span>Pinggy Tunnel</span>
            </h1>
            <p className="text-sm text-cyan-100/70 mt-1">
              Expose this server to players instantly over port 443 — start free with zero token, or switch to Pro with an optional token.
            </p>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#040e1a]/90 border border-cyan-500/25 font-mono text-xs shrink-0">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                status === "running"
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                  : status === "starting"
                  ? "bg-amber-400 animate-pulse"
                  : status === "error"
                  ? "bg-red-400"
                  : "bg-slate-500"
              }`}
            />
            <span className="uppercase tracking-wider text-cyan-100 font-semibold">
              {loading ? "Checking" : `${status} · ${(info?.tier || tier).toUpperCase()}`}
            </span>
          </div>
        </div>

        {/* Missing SSH Warning */}
        {info && !info.sshAvailable && (
          <div className="p-4 rounded-xl border border-amber-400/40 bg-amber-500/10 text-amber-100 flex items-start gap-3 text-sm">
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-200">OpenSSH client not detected</p>
              <p className="text-amber-100/80 mt-0.5 text-xs">
                Install <code className="font-mono text-amber-300">openssh-client</code> on your host machine (automatically handled by <code className="font-mono text-amber-300">install.sh</code>) to launch Pinggy tunnels.
              </p>
            </div>
          </div>
        )}

        {/* Errors */}
        {(actionError || info?.error) && (
          <div className="p-4 rounded-xl border border-red-400/35 bg-red-500/10 text-red-200 flex items-start gap-3 text-sm">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <span>{actionError || info?.error}</span>
          </div>
        )}

        {/* Active Connect Address Banner */}
        {info?.connectAddress && (
          <div className="rounded-2xl p-5 bg-gradient-to-r from-blue-600/20 via-cyan-500/15 to-emerald-500/20 border border-amber-400/40 shadow-lg">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-widest text-amber-300 font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Public Connect Address ({info.protocol.toUpperCase()} · {info.tier === "pro" ? "PRO" : "FREE NO TOKEN"})
                </p>
                <p className="font-mono text-lg sm:text-xl font-bold text-white mt-1 break-all">
                  {info.connectAddress}
                </p>
                {info.publicUrl && info.publicUrl !== info.connectAddress && (
                  <p className="font-mono text-xs text-cyan-200/80 mt-1 break-all">
                    Endpoint: {info.publicUrl}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyText(info.connectAddress!, "addr")}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#040b14] font-semibold text-xs transition-colors cursor-pointer"
                >
                  {copiedAddr ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedAddr ? "Copied!" : "Copy Address"}
                </button>
                {info.protocol === "http" && info.publicUrl && (
                  <a
                    href={info.publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 text-xs font-semibold transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    Open
                  </a>
                )}
              </div>
            </div>
            {info.urls.length > 1 && (
              <div className="mt-4 pt-3 border-t border-cyan-500/20 flex flex-wrap items-center gap-2">
                {info.urls.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => copyText(url, "url")}
                    className="px-2.5 py-1 rounded-lg bg-[#040e1a]/70 hover:bg-[#040e1a] border border-cyan-500/25 font-mono text-[11px] text-cyan-200 transition-colors cursor-pointer"
                    title="Click to copy endpoint"
                  >
                    {copiedUrl ? "Copied · " : ""}{url}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Configuration Card */}
        <div className="rounded-2xl p-6 bg-[#061526]/80 border border-cyan-500/20 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <ServerIcon className="w-4 h-4 text-emerald-400" />
              Tunnel Mode & Configuration
            </h2>
            <span className="text-[11px] font-mono text-cyan-200/60">
              {tier === "free" ? "Endpoint: free.pinggy.io (No Token)" : "Endpoint: pro.pinggy.io (Token Optional)"}
            </span>
          </div>

          {/* Free vs Pro Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="radiogroup" aria-label="Pinggy Tunnel Mode">
            {PINGGY_TIERS.map((mode) => {
              const selected = tier === mode.id;
              const isFree = mode.id === "free";
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={isProcessing}
                  onClick={() => setTier(mode.id)}
                  className={`text-left rounded-xl p-4 border transition-all cursor-pointer ${
                    selected
                      ? isFree
                        ? "bg-gradient-to-br from-emerald-500/15 via-cyan-500/10 to-blue-600/15 border-emerald-400/60 shadow-[0_0_20px_rgba(16,185,129,0.12)]"
                        : "bg-gradient-to-br from-amber-500/15 via-cyan-500/10 to-blue-600/15 border-amber-400/65 shadow-[0_0_20px_rgba(251,191,36,0.12)]"
                      : "bg-[#040e1a]/75 border-cyan-500/20 hover:border-cyan-400/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-white flex items-center gap-2">
                      {isFree ? (
                        <Sparkles className={`w-4 h-4 ${selected ? "text-emerald-400" : "text-cyan-400"}`} />
                      ) : (
                        <Crown className={`w-4 h-4 ${selected ? "text-amber-300" : "text-cyan-400"}`} />
                      )}
                      {mode.label}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded border ${
                        isFree
                          ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                          : "bg-amber-500/15 border-amber-400/35 text-amber-300"
                      }`}
                    >
                      {mode.badge}
                    </span>
                  </div>
                  <p className="text-xs text-cyan-100/70 mt-1.5 leading-relaxed">
                    {mode.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="pinggy-protocol"
                className="block text-xs font-mono uppercase tracking-wider text-cyan-200/80 mb-1.5"
              >
                Protocol
              </label>
              <select
                id="pinggy-protocol"
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as PinggyProtocol)}
                disabled={isProcessing}
                className="w-full rounded-xl bg-[#040e1a] border border-cyan-500/25 focus:border-amber-400/60 px-3.5 py-2.5 text-sm text-white outline-none"
              >
                {PINGGY_PROTOCOLS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="pinggy-region"
                className="block text-xs font-mono uppercase tracking-wider text-cyan-200/80 mb-1.5"
              >
                Pinggy Region
              </label>
              <select
                id="pinggy-region"
                value={region}
                onChange={(e) => setRegion(e.target.value as PinggyRegion)}
                disabled={isProcessing}
                className="w-full rounded-xl bg-[#040e1a] border border-cyan-500/25 focus:border-amber-400/60 px-3.5 py-2.5 text-sm text-white outline-none"
              >
                {PINGGY_REGIONS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id === "a"
                      ? `Auto (${tier === "pro" ? "pro.pinggy.io" : "free.pinggy.io"})`
                      : `${r.label} (${r.host})`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="pinggy-port"
                className="block text-xs font-mono uppercase tracking-wider text-cyan-200/80 mb-1.5"
              >
                Local Server Port
              </label>
              <input
                id="pinggy-port"
                type="number"
                min={1}
                max={65535}
                value={localPort}
                onChange={(e) => setLocalPort(e.target.value)}
                disabled={isProcessing}
                className="w-full rounded-xl bg-[#040e1a] border border-cyan-500/25 focus:border-amber-400/60 px-3.5 py-2.5 text-sm text-white font-mono outline-none"
              />
            </div>
          </div>

          {/* Mode-Specific Token Section */}
          {tier === "free" ? (
            <div className="rounded-xl p-3.5 bg-emerald-500/10 border border-emerald-400/30 flex items-start gap-3 text-xs text-emerald-100">
              <Sparkles className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-emerald-200">Free Pinggy Tunnel — No Token Needed</p>
                <p className="text-emerald-100/80 mt-0.5">
                  Connects directly without authentication. Need a static domain or unlimited session time? Switch to{" "}
                  <button
                    type="button"
                    onClick={() => setTier("pro")}
                    className="underline text-amber-300 hover:text-amber-200 font-semibold cursor-pointer"
                  >
                    Pro Tunnel
                  </button>{" "}
                  (Pro token optional).
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl p-4 bg-[#040e1a]/75 border border-amber-400/30 space-y-2">
              <label
                htmlFor="pinggy-token"
                className="text-xs font-mono uppercase tracking-wider text-amber-200 flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5 text-amber-300" />
                Pinggy Pro Token (Optional — Memory Only)
              </label>
              <input
                id="pinggy-token"
                type="password"
                placeholder={
                  info?.hasEnvToken
                    ? "Using server PINGGY_TOKEN from .env (leave blank or override)"
                    : "Optional: paste your Pinggy Pro token (leave blank to launch without token)"
                }
                value={tunnelToken}
                onChange={(e) => setTunnelToken(e.target.value)}
                disabled={isProcessing}
                className="w-full rounded-xl bg-[#020810] border border-cyan-500/25 focus:border-amber-400/60 px-3.5 py-2.5 text-sm text-white font-mono outline-none"
              />
              <p className="text-[11px] text-cyan-200/65">
                Pro token is completely optional — if left blank, the tunnel still starts via <code className="font-mono text-amber-300">pro.pinggy.io</code> (or uses <code className="font-mono text-amber-300">PINGGY_TOKEN</code> from <code className="font-mono text-amber-300">.env</code> if configured). Never saved to browser storage or database logs.
              </p>
            </div>
          )}

          {/* Command Preview */}
          <div className="rounded-xl px-3.5 py-2.5 bg-[#040e1a]/90 border border-cyan-500/20 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-300/65 block">
                SSH Command Preview
              </span>
              <code className="text-xs font-mono text-cyan-100 break-all">{commandPreview}</code>
            </div>
            <button
              type="button"
              onClick={() => copyText(commandPreview, "cmd")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-100 font-mono text-[11px] shrink-0 cursor-pointer"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCmd ? "Copied" : "Copy"}
            </button>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {!isActive ? (
              <button
                type="button"
                onClick={() => handleStart(false)}
                disabled={isProcessing || loading || (info ? !info.sshAvailable : false)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 hover:from-blue-500 hover:to-emerald-400 border border-amber-400/35 text-white font-semibold text-sm shadow-md transition-all disabled:opacity-50 cursor-pointer"
              >
                {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                <span>{tier === "free" ? "Start Free Pinggy Tunnel" : "Start Pro Pinggy Tunnel"}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleStop}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-400/35 text-red-300 font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isProcessing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Square className="w-4 h-4" />}
                  <span>Stop Tunnel</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStart(true)}
                  disabled={isProcessing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isProcessing ? "animate-spin" : ""}`} />
                  <span>Restart</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={fetchStatus}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#040e1a] hover:bg-cyan-500/10 border border-cyan-500/25 text-cyan-200 text-xs font-mono transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Status
            </button>
          </div>
        </div>

        {/* Live Logs */}
        <div className="rounded-2xl p-4 bg-[#040e1a]/90 border border-cyan-500/20 shadow-lg flex flex-col h-[320px]">
          <div className="flex items-center justify-between mb-2.5 px-1">
            <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300/80 flex items-center gap-2 font-semibold">
              <TerminalIcon className="w-3.5 h-3.5 text-amber-400" />
              Tunnel Output
            </h3>
            {info?.startedAt && (
              <span className="text-[11px] font-mono text-cyan-200/50">
                Started {new Date(info.startedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
          <div className="flex-1 rounded-xl bg-[#020810] border border-cyan-500/15 p-3 font-mono text-xs text-cyan-100/85 overflow-y-auto whitespace-pre-wrap leading-relaxed custom-scrollbar">
            {info?.logs || "Choose Free (no token needed) or Pro (token optional) above and start the Pinggy tunnel."}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
