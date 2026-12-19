import React, { useEffect, useState } from "react";
import axios from "axios";
import { motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import {
  Sparkles,
  Bot,
  Send,
  Rocket,
  Cpu,
  HardDrive,
  Terminal,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Key,
  Copy,
  Check,
  Wand2,
  MessageSquare,
} from "lucide-react";
import type { ServerBlueprint } from "../utils/aiBlueprint";

interface AiStatus {
  activeProvider: "gemini" | "openai-compatible" | "none";
  geminiConfigured: boolean;
  geminiModel: string;
  openaiCompatibleConfigured: boolean;
  openaiCompatibleModel: string | null;
  openaiCompatibleHost: string | null;
  envHint: string;
}

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  meta?: string;
}

const STARTER_PROMPTS = [
  {
    title: "Paper SMP (20 Players)",
    prompt: "Paper 1.21.4 survival SMP for 20 players with 4GB RAM, anti-cheat, land claiming, and tuned view-distance.",
  },
  {
    title: "Fabric Modded Co-op",
    prompt: "Fabric 1.21.1 lightweight modded server for 8 friends with 6GB RAM, performance mods, and voice chat.",
  },
  {
    title: "Purpur SkyBlock",
    prompt: "Purpur 1.21.4 SkyBlock server with 6GB RAM, economy plugins, island protection, and optimized entity limits.",
  },
  {
    title: "Velocity Proxy Hub",
    prompt: "Velocity 3.4 proxy network gateway with 2GB RAM connecting lobby and survival backend servers.",
  },
];

export default function AiBuilderPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"builder" | "assistant" | "api">("builder");
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [provider, setProvider] = useState<"auto" | "gemini" | "openai-compatible">("auto");
  const [servers, setServers] = useState<any[]>([]);
  const [selectedServerId, setSelectedServerId] = useState<string>("");

  // Builder state
  const [prompt, setPrompt] = useState("");
  const [isBuilding, setIsBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [blueprint, setBlueprint] = useState<ServerBlueprint | null>(null);
  const [propsPreview, setPropsPreview] = useState("");
  const [buildMeta, setBuildMeta] = useState<string | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deployMsg, setDeployMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Chat state
  const [chatMessages, setChatMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [isChatting, setIsChatting] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [copiedCurl, setCopiedCurl] = useState(false);

  useEffect(() => {
    axios
      .get<AiStatus>("/api/ai/status")
      .then((res) => setStatus(res.data))
      .catch(() => {});
    axios
      .get("/api/servers")
      .then((res) => {
        if (Array.isArray(res.data)) setServers(res.data);
      })
      .catch(() => {});
  }, []);

  const handleRunBuilder = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim()) {
      setBuildError("Describe the server you want AI Builder to design.");
      return;
    }
    setIsBuilding(true);
    setBuildError(null);
    setDeployMsg(null);
    try {
      const res = await axios.post("/api/ai/builder", {
        prompt: prompt.trim(),
        provider,
      });
      setBlueprint(res.data.blueprint);
      setPropsPreview(res.data.serverPropertiesPreview || "");
      setBuildMeta(`${res.data.provider} · ${res.data.model}`);
    } catch (err: any) {
      setBuildError(err?.response?.data?.error || "Failed to generate server blueprint.");
    } finally {
      setIsBuilding(false);
    }
  };

  const handleDeployBlueprint = async () => {
    if (!blueprint) return;
    setIsDeploying(true);
    setDeployMsg(null);
    try {
      const createRes = await axios.post("/api/servers", {
        name: blueprint.name,
        type: blueprint.type,
        version: blueprint.version,
        ram: blueprint.ram,
        disk_mb: blueprint.diskMb,
        nodeId: "auto",
      });
      const createdId = createRes.data?.id || createRes.data?.server?.id;
      if (createdId && Object.keys(blueprint.serverProperties || {}).length > 0) {
        try {
          await axios.post("/api/ai/apply-properties", {
            serverId: createdId,
            blueprint,
          });
        } catch {
          // non-fatal if remote node applies separately
        }
      }
      setDeployMsg({
        type: "success",
        text: `Deployed "${blueprint.name}" (${blueprint.type} ${blueprint.version}) successfully!`,
      });
      if (createdId) {
        setTimeout(() => navigate(`/servers/${createdId}`), 900);
      }
    } catch (err: any) {
      setDeployMsg({
        type: "error",
        text: err?.response?.data?.error || "Failed to deploy blueprint. Verify an online node with free port allocations is available.",
      });
    } finally {
      setIsDeploying(false);
    }
  };

  const handleSendChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const content = chatInput.trim();
    if (!content || isChatting) return;

    const nextMessages: ChatMsg[] = [...chatMessages, { role: "user", content }];
    setChatMessages(nextMessages);
    setChatInput("");
    setChatError(null);
    setIsChatting(true);
    try {
      const res = await axios.post("/api/ai/chat", {
        messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        provider,
        serverId: selectedServerId || undefined,
      });
      setChatMessages([
        ...nextMessages,
        {
          role: "assistant",
          content: res.data.reply,
          meta: `${res.data.provider} · ${res.data.model}`,
        },
      ]);
    } catch (err: any) {
      setChatError(err?.response?.data?.error || "Failed to reach AI provider.");
    } finally {
      setIsChatting(false);
    }
  };

  const curlSnippet = `curl -X POST "${window.location.origin}/api/ai/builder" \\
  -H "Authorization: Bearer tigergp-YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"prompt":"Paper 1.21.4 SMP for 15 players with 4GB RAM"}'`;

  const copyCurl = () => {
    navigator.clipboard.writeText(curlSnippet);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 2000);
  };

  const anyProviderConfigured = Boolean(
    status && (status.geminiConfigured || status.openaiCompatibleConfigured)
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto w-full space-y-6 pb-16"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-white flex items-center gap-3">
            <span className="p-2.5 rounded-xl bg-gradient-to-tr from-blue-600 via-cyan-500 to-amber-400 text-[#040b14] shadow-md">
              <Sparkles className="w-6 h-6" />
            </span>
            <span>AI Builder & Assistant</span>
          </h1>
          <p className="text-sm text-cyan-100/75 mt-1.5">
            Design and deploy tuned Minecraft servers from natural language, chat with server diagnostics AI, or trigger builds using any tigergp API key.
          </p>
        </div>

        {/* Provider Selector */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#040e1a]/90 border border-cyan-500/25">
            <span
              className={`w-2 h-2 rounded-full ${
                anyProviderConfigured ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="text-xs font-mono text-cyan-100">
              {status
                ? status.activeProvider === "gemini"
                  ? `Gemini (${status.geminiModel})`
                  : status.activeProvider === "openai-compatible"
                  ? `${status.openaiCompatibleHost || "OpenAI-Compat"} (${status.openaiCompatibleModel})`
                  : "Env Key Needed"
                : "Checking..."}
            </span>
          </div>
          <label htmlFor="ai-provider-select" className="sr-only">
            AI Provider
          </label>
          <select
            id="ai-provider-select"
            value={provider}
            onChange={(e) => setProvider(e.target.value as any)}
            className="rounded-xl bg-[#040e1a] border border-cyan-500/25 px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400/60"
          >
            <option value="auto">Provider: Auto</option>
            <option value="gemini">Gemini (Server Env)</option>
            <option value="openai-compatible">Any OpenAI-Compatible</option>
          </select>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-cyan-500/20 pb-3" role="tablist">
        {[
          { id: "builder", label: "AI Builder", icon: <Wand2 className="w-4 h-4" /> },
          { id: "assistant", label: "AI Assistant", icon: <MessageSquare className="w-4 h-4" /> },
          { id: "api", label: "API Key Automation", icon: <Key className="w-4 h-4" /> },
        ].map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id as any)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                active
                  ? "bg-cyan-500/20 text-white border border-amber-400/45 shadow-sm"
                  : "bg-[#040e1a]/70 text-cyan-200/75 border border-cyan-500/15 hover:text-white hover:bg-cyan-500/10"
              }`}
            >
              <span className={active ? "text-amber-300" : "text-cyan-400"}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Provider Env Guidance Banner when unconfigured */}
      {status && !anyProviderConfigured && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/35 text-amber-100 text-xs flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-200">No server-side AI provider key detected yet</p>
            <p className="text-amber-100/80 leading-relaxed">
              Add <code className="font-mono text-amber-300">GEMINI_API_KEY</code> in <strong>Settings → Secrets</strong> (or set <code className="font-mono text-amber-300">AI_API_KEY</code>, <code className="font-mono text-amber-300">AI_BASE_URL</code>, and <code className="font-mono text-amber-300">AI_MODEL</code> in your server <code className="font-mono text-amber-300">.env</code> for OpenAI, Groq, OpenRouter, or Ollama).
            </p>
          </div>
        </div>
      )}

      {/* TAB 1: AI BUILDER */}
      {activeTab === "builder" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleRunBuilder}
              className="rounded-2xl p-5 bg-[#061526]/85 border border-cyan-500/20 shadow-xl space-y-4"
            >
              <label
                htmlFor="ai-builder-prompt"
                className="block text-sm font-semibold text-white flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                Describe Your Server
              </label>
              <textarea
                id="ai-builder-prompt"
                rows={5}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Example: Build a Paper 1.21.4 SMP server for 25 players with 6GB RAM, EssentialsX, LuckPerms, anti-cheat, and tuned view-distance."
                className="w-full rounded-xl bg-[#040e1a] border border-cyan-500/25 focus:border-amber-400/60 p-3.5 text-sm text-white placeholder:text-cyan-200/35 outline-none resize-none"
              />
              <button
                type="submit"
                disabled={isBuilding}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 via-cyan-500 to-emerald-500 hover:from-blue-500 hover:to-emerald-400 border border-amber-400/35 text-white font-semibold text-sm shadow-md transition-all disabled:opacity-50 cursor-pointer"
              >
                {isBuilding ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Generating Blueprint...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-4 h-4" />
                    <span>Run AI Builder</span>
                  </>
                )}
              </button>
              {buildError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-400/30 text-xs text-red-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{buildError}</span>
                </div>
              )}
            </form>

            <div className="rounded-2xl p-4 bg-[#040e1a]/80 border border-cyan-500/15 space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-cyan-300/80 font-semibold">
                Starter Templates
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                {STARTER_PROMPTS.map((tpl) => (
                  <button
                    key={tpl.title}
                    type="button"
                    onClick={() => setPrompt(tpl.prompt)}
                    className="text-left p-3 rounded-xl bg-[#061526]/70 hover:bg-cyan-500/10 border border-cyan-500/15 hover:border-amber-400/35 transition-all cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-cyan-100">{tpl.title}</p>
                    <p className="text-[11px] text-cyan-200/60 mt-0.5 line-clamp-2">{tpl.prompt}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            {!blueprint ? (
              <div className="h-full min-h-[360px] rounded-2xl border border-dashed border-cyan-500/25 bg-[#040e1a]/60 flex flex-col items-center justify-center p-8 text-center">
                <Bot className="w-12 h-12 text-cyan-400/60 mb-3" />
                <h2 className="text-lg font-semibold text-white">Ready to Architect Your Server</h2>
                <p className="text-sm text-cyan-200/65 max-w-md mt-1.5">
                  Describe your target player count, software, and playstyle. AI Builder returns a ready-to-deploy blueprint with RAM sizing, plugins/mods, JVM flags, and <code className="font-mono text-amber-300">server.properties</code>.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl p-6 bg-[#061526]/90 border border-amber-400/35 shadow-xl space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-cyan-500/20 pb-4">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-widest text-amber-300">
                      Generated Blueprint {buildMeta ? `· ${buildMeta}` : ""}
                    </p>
                    <h2 className="text-xl font-bold text-white mt-1">{blueprint.name}</h2>
                    <p className="text-sm text-cyan-100/75 mt-1">{blueprint.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDeployBlueprint}
                    disabled={isDeploying}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#040b14] font-bold text-sm shadow-md transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    {isDeploying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
                    <span>Deploy Now</span>
                  </button>
                </div>

                {deployMsg && (
                  <div
                    className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                      deployMsg.type === "success"
                        ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                        : "bg-red-500/15 border-red-400/40 text-red-200"
                    }`}
                  >
                    {deployMsg.type === "success" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                    )}
                    <span>{deployMsg.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-[#040e1a] border border-cyan-500/20">
                    <span className="text-[10px] font-mono uppercase text-cyan-300/70">Software</span>
                    <p className="text-sm font-bold text-white mt-0.5">{blueprint.type}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#040e1a] border border-cyan-500/20">
                    <span className="text-[10px] font-mono uppercase text-cyan-300/70">Version</span>
                    <p className="text-sm font-bold text-white font-mono mt-0.5">{blueprint.version}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#040e1a] border border-cyan-500/20">
                    <span className="text-[10px] font-mono uppercase text-cyan-300/70 flex items-center gap-1">
                      <Cpu className="w-3 h-3" /> RAM
                    </span>
                    <p className="text-sm font-bold text-emerald-300 font-mono mt-0.5">{blueprint.ram} GB</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#040e1a] border border-cyan-500/20">
                    <span className="text-[10px] font-mono uppercase text-cyan-300/70 flex items-center gap-1">
                      <HardDrive className="w-3 h-3" /> Disk
                    </span>
                    <p className="text-sm font-bold text-amber-300 font-mono mt-0.5">
                      {(blueprint.diskMb / 1024).toFixed(1)} GB
                    </p>
                  </div>
                </div>

                {blueprint.recommendedPluginsOrMods.length > 0 && (
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300/80 mb-2">
                      Recommended Add-ons
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {blueprint.recommendedPluginsOrMods.map((item) => (
                        <span
                          key={item}
                          className="px-2.5 py-1 rounded-lg bg-blue-500/15 border border-blue-400/30 text-blue-100 text-xs font-mono"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {propsPreview && (
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300/80 mb-2 flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-amber-400" />
                      server.properties
                    </h3>
                    <pre className="p-3.5 rounded-xl bg-[#020810] border border-cyan-500/20 font-mono text-xs text-cyan-100 overflow-x-auto">
                      {propsPreview}
                    </pre>
                  </div>
                )}

                {blueprint.startupNotes.length > 0 && (
                  <div>
                    <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300/80 mb-2">
                      Setup Notes
                    </h3>
                    <ul className="list-disc list-inside space-y-1 text-xs text-cyan-100/80">
                      {blueprint.startupNotes.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: AI ASSISTANT */}
      {activeTab === "assistant" && (
        <div className="rounded-2xl bg-[#061526]/85 border border-cyan-500/20 shadow-xl flex flex-col h-[560px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-cyan-500/20 flex flex-wrap items-center justify-between gap-3 bg-[#040e1a]/70">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Bot className="w-4 h-4 text-cyan-400" />
              <span>tigergp Diagnostics & Ops Chat</span>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="ai-server-context" className="text-[11px] font-mono text-cyan-200/70">
                Context:
              </label>
              <select
                id="ai-server-context"
                value={selectedServerId}
                onChange={(e) => setSelectedServerId(e.target.value)}
                className="rounded-lg bg-[#040e1a] border border-cyan-500/25 px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value="">General Hosting</option>
                {servers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.type} {s.version})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
            {chatMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-cyan-200/65 max-w-md mx-auto">
                <Sparkles className="w-10 h-10 text-amber-400/70 mb-3" />
                <p className="text-sm font-medium text-white">Ask anything about your Minecraft servers</p>
                <p className="text-xs mt-1">
                  Paste crash logs, ask for JVM tuning flags, plugin compatibility checks, or Pinggy tunnel troubleshooting.
                </p>
              </div>
            ) : (
              chatMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                      m.role === "user"
                        ? "bg-gradient-to-r from-blue-600/80 to-cyan-600/80 text-white border border-cyan-400/30"
                        : "bg-[#040e1a] text-cyan-50 border border-cyan-500/20"
                    }`}
                  >
                    {m.content}
                    {m.meta && (
                      <div className="text-[10px] font-mono text-amber-300/75 mt-2">{m.meta}</div>
                    )}
                  </div>
                </div>
              ))
            )}
            {isChatting && (
              <div className="flex items-center gap-2 text-xs text-cyan-300 font-mono">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span>Thinking...</span>
              </div>
            )}
            {chatError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-400/30 text-xs text-red-200">
                {chatError}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSendChat}
            className="p-3.5 border-t border-cyan-500/20 bg-[#040e1a]/80 flex items-center gap-2.5"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about TPS optimization, JVM flags, plugins, or errors..."
              className="flex-1 rounded-xl bg-[#061526] border border-cyan-500/25 focus:border-amber-400/60 px-4 py-2.5 text-sm text-white placeholder:text-cyan-200/40 outline-none"
            />
            <button
              type="submit"
              disabled={isChatting || !chatInput.trim()}
              aria-label="Send AI message"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#040b14] font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: API AUTOMATION */}
      {activeTab === "api" && (
        <div className="rounded-2xl p-6 bg-[#061526]/85 border border-cyan-500/20 shadow-xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <Key className="w-5 h-5 text-amber-400" />
                Run AI Builder With Any tigergp API Key
              </h2>
              <p className="text-xs text-cyan-100/75 mt-1">
                Every <code className="font-mono text-amber-300">/api/ai/*</code> endpoint accepts Bearer <code className="font-mono text-cyan-300">tigergp-...</code> API keys for bots, CI pipelines, and Discord integrations.
              </p>
            </div>
            <Link
              to="/api-keys"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-300 text-xs font-semibold transition-colors shrink-0"
            >
              <Key className="w-3.5 h-3.5" />
              Manage API Keys
            </Link>
          </div>

          <div className="relative">
            <pre className="p-4 rounded-xl bg-[#020810] border border-cyan-500/20 font-mono text-xs text-cyan-100 overflow-x-auto leading-relaxed">
              {curlSnippet}
            </pre>
            <button
              type="button"
              onClick={copyCurl}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 text-xs font-mono cursor-pointer"
            >
              {copiedCurl ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCurl ? "Copied" : "Copy"}
            </button>
          </div>

          <div className="p-4 rounded-xl bg-[#040e1a] border border-cyan-500/20 space-y-2 text-xs text-cyan-100/80">
            <p className="font-semibold text-white">Supported Server-Side AI Providers (in .env / Settings → Secrets)</p>
            <ul className="list-disc list-inside space-y-1 font-mono text-[11px] text-cyan-200/80">
              <li><span className="text-emerald-300">Gemini (Default):</span> GEMINI_API_KEY (optional GEMINI_MODEL=gemini-helium)</li>
              <li><span className="text-cyan-300">OpenAI / Groq / OpenRouter / DeepSeek:</span> AI_API_KEY + AI_BASE_URL + AI_MODEL</li>
              <li><span className="text-amber-300">Local Ollama:</span> AI_BASE_URL=http://127.0.0.1:11434/v1 + AI_MODEL=llama3.1</li>
            </ul>
          </div>
        </div>
      )}
    </motion.div>
  );
}
