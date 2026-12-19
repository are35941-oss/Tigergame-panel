import React, { useEffect, useState } from "react"; 
import { LoadingOverlay } from "../components/LoadingOverlay";
import { useParams, Link, Routes, Route, useLocation } from "react-router-dom";
import axios from "axios";
import { Terminal, Folder, Play, Square, RefreshCw, ArrowLeft, Sliders, Archive, AlertTriangle, Copy, Check, Menu, X, Users, LogOut, Lock, Power, Server as ServerIcon } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

import ServerConsole from "../components/ServerConsole";
import FileManager from "../components/FileManager";
import ServerSettings from "../components/ServerSettings";
import ServerProperties from "../components/ServerProperties";
import ServerBackups from "../components/ServerBackups";
import PluginManager from "../components/PluginManager";
import ModManager from "../components/ModManager";
import SubUsersManager from "../components/SubUsersManager";
import ServerSFTP from "../components/ServerSFTP";
import PlayitTunnel from "./PlayitTunnel";
import PinggyTunnel from "./PinggyTunnel";
import { Puzzle, Box, Network } from "lucide-react";
import { Settings, Globe, Radio } from "lucide-react";
import { useSettings } from "../context/SettingsContext";


export default function ServerView() {
  const { id } = useParams();
  const { enablePlayit, enablePinggy } = useSettings();
  const [server, setServer] = useState<any>(null);
  const [totalSystemRam, setTotalSystemRam] = useState<number>(0);
  const [showRamWarning, setShowRamWarning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  

  const handleCopyIp = () => {
    if (!server) return;
    const textToCopy = server.ipAlias ? `${server.ipAlias}:${server.port}` : `${window.location.hostname}:${server.port}`;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const fetchServer = async () => {
    try {
      const res = await axios.get(`/api/servers/${id}`);
      setServer(res.data);
    } catch(e) {}
  };

  useEffect(() => {
    fetchServer();
    axios.get("/api/system/stats").then(res => {
      setTotalSystemRam(res.data.totalMemory / (1024 * 1024 * 1024));
    }).catch(() => {});
    const interval = setInterval(fetchServer, 5000);
    return () => clearInterval(interval);
  }, [id]);

  const executeAction = async (action: string) => {
    setIsProcessing(true);
    setActionError(null);
    try {
       await axios.post(`/api/servers/${id}/${action}`);
       await fetchServer();
    } catch(e: any) {
       const msg = e?.response?.data?.error || `Unable to send ${action} signal to host node.`;
       setActionError(msg);
    } finally {
       setIsProcessing(false);
    }
  };

  const handleAction = async (action: string) => {
    if (server?.nodeStatus && server.nodeStatus !== "online") {
      setActionError(`Host node "${server.nodeName || server.nodeId}" is currently ${server.nodeStatus}. Power controls are unavailable until its daemon reconnects.`);
      return;
    }
    if (action === 'start' && totalSystemRam > 0 && server?.ram > totalSystemRam && !showRamWarning) {
      setShowRamWarning(true);
      return;
    }
    executeAction(action);
  };

  if (!server) return (
    <div className="h-full flex items-center justify-center p-8">
      <motion.div
        animate={{ scale: [1, 1.2, 1], rotate: [0, 180, 360] }}
        transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
        className="w-12 h-12 border-2 border-cyan-400 border-t-amber-400 rounded-full"
      />
    </div>
  );

  if (server.suspended) return (
    <div className="h-full flex items-center justify-center p-8">
      <div className="max-w-md w-full rounded-2xl border border-red-500/20 bg-black/40 dark:bg-black/40 backdrop-blur-md p-8 text-center flex flex-col items-center">
        <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center border border-red-500/20 mb-4">
          <Lock className="w-8 h-8 text-red-400" />
        </div>
        <h2 className="text-xl font-bold text-foreground mb-2">Server Suspended</h2>
        <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
          This server has been suspended by an administrator. You cannot access or manage this server until the suspension is removed.
        </p>
        <Link 
          to="/servers" 
          className="inline-flex items-center justify-center px-6 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-foreground text-sm font-medium rounded-lg transition-colors border border-border-subtle"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  );

  const tabs: any[] = [
    { name: "Terminal", path: `/servers/${id}`, exactPath: "", icon: <Terminal size={18} /> },
    { name: "File Manager", path: `/servers/${id}/files`, exactPath: "files", icon: <Folder size={18} /> },
    { name: "SFTP Details", path: `/servers/${id}/sftp`, exactPath: "sftp", icon: <Network size={18} /> },
    { name: "Sub-Users", path: `/servers/${id}/subusers`, exactPath: "subusers", icon: <Users size={18} /> },
  ];

  const isProxy = ["VELOCITY", "BUNGEECORD", "WATERFALL"].includes(server?.type?.toUpperCase() || "");
  const serverTypeUpper = (server?.type || "").toUpperCase();
  const isPluginSoftware = ["PAPER", "SPIGOT", "BUKKIT", "PURPUR"].includes(serverTypeUpper);
  const isModSoftware = ["FORGE", "FABRIC", "NEOFORGE", "QUILT"].includes(serverTypeUpper);
  
  if (!isProxy) {
    tabs.splice(1, 0, { name: "Properties", path: `/servers/${id}/properties`, exactPath: "properties", icon: <Sliders size={18} /> });
  }

  // Only allow plugins for Paper/Spigot/Bukkit/Purpur, strictly disabled for proxies
  if (!isProxy && isPluginSoftware) {
    tabs.push({ name: "Plugins", path: `/servers/${id}/plugins`, exactPath: "plugins", icon: <Puzzle size={18} /> });
  }

  // Only allow mods for Forge/Fabric/NeoForge/Quilt, strictly disabled for proxies
  if (!isProxy && isModSoftware) {
    tabs.push({ name: "Mods", path: `/servers/${id}/mods`, exactPath: "mods", icon: <Box size={18} /> });
  }

  tabs.push(
    { name: "Settings", path: `/servers/${id}/settings`, exactPath: "settings", icon: <Settings size={18} /> },
    { name: "Backup", path: `/servers/${id}/backup`, exactPath: "backup", icon: <Archive size={18} /> }
  );

  if (enablePinggy !== false) {
    tabs.push(
      { name: "Pinggy Tunnel", path: `/servers/${id}/pinggy`, exactPath: "pinggy", icon: <Radio size={18} /> }
    );
  }

  if (enablePlayit) {
    tabs.push(
      { name: "Playit Tunnel", path: `/servers/${id}/playit`, exactPath: "playit", icon: <Globe size={18} /> }
    );
  }

  const navTabs: any[] = [
    { name: "Back to Dashboard", path: `/servers`, exactPath: "back", icon: <LogOut size={18} /> }
  ];

  return (
    <motion.div 
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      className="flex h-full bg-transparent overflow-hidden"
    >
            
      
      {/* Drawer Overlay */}
      {sidebarOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity" 
          onClick={() => setSidebarOpen(false)} 
        />
      )}

      {/* Sidebar */}
      <div className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#040e1a]/95 md:bg-[#040e1a]/80 backdrop-blur-3xl border-r border-cyan-500/20 flex flex-col shadow-2xl transform transition-transform duration-300 ease-in-out md:relative md:translate-x-0 shrink-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
          <div className="flex items-center gap-3 min-w-0">
             <Link to="/servers" className="p-1.5 bg-muted hover:bg-white/[0.08] border border-border-subtle shadow-sm rounded-lg text-muted-foreground hover:text-foreground transition-all shrink-0">
              <ArrowLeft size={16} />
            </Link>
            <h1 className="text-lg font-bold tracking-tight text-foreground truncate pr-2">{server.name}</h1>
          </div>
          <button 
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-1.5 text-muted-foreground hover:text-foreground bg-muted rounded-lg transition-colors"
          >
            <X size={16} />
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-1 custom-scrollbar">
          {/* Status & Quick Actions */}
          <div className="mb-4 p-3 bg-muted-subtle rounded-xl border border-cyan-500/20">
             <div className="flex items-center space-x-2 mb-2">
                <span className="flex h-2 w-2 relative shrink-0">
                   {server.status === 'online' && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>}
                   <span className={`relative inline-flex rounded-full h-2 w-2 ${server.status === 'online' ? 'bg-emerald-500' : 'bg-zinc-600'}`}></span>
                </span>
                <span className="text-xs font-medium text-foreground-muted capitalize">{server.status}</span>
                <span className="text-xs text-muted-foreground">•</span>
                <button onClick={handleCopyIp} className="flex items-center space-x-1.5 px-1.5 py-0.5 rounded-md hover:bg-muted-hover transition-colors group cursor-pointer truncate" title="Copy Connection Info">
                  <span className="text-[11px] font-mono text-muted-foreground group-hover:text-foreground-muted transition-colors truncate">
                    {server.ipAlias ? `${server.ipAlias}:${server.port}` : server.port}
                  </span>
                  {copied ? <Check size={12} className="text-emerald-400 shrink-0" /> : <Copy size={12} className="text-muted-foreground group-hover:text-foreground-muted transition-colors shrink-0" />}
                </button>
             </div>
             <div className="flex items-center justify-between gap-2 text-[11px] font-mono px-2 py-1 mb-3 rounded-lg bg-[#040b14]/70 border border-cyan-500/15">
               <span className="flex items-center gap-1.5 text-cyan-200/80 truncate">
                 <ServerIcon className="w-3 h-3 text-cyan-400 shrink-0" />
                 <span className="truncate">{server.nodeName || "Local Node"}</span>
               </span>
               <span className={`uppercase text-[10px] font-semibold shrink-0 ${
                 (server.nodeStatus || 'online') === 'online'
                   ? 'text-emerald-400'
                   : server.nodeStatus === 'maintenance'
                   ? 'text-amber-300'
                   : 'text-red-400'
               }`}>
                 {server.nodeStatus || 'online'}
               </span>
             </div>
             <div className="grid grid-cols-2 gap-2">
                {server.status !== 'online' ? (
                  <button
                    disabled={isProcessing || (server.nodeStatus && server.nodeStatus !== 'online')}
                    onClick={() => { handleAction('start'); setSidebarOpen(false); }}
                    className="col-span-2 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 font-semibold rounded-lg transition-all border border-emerald-500/20 flex items-center justify-center text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {isProcessing ? <div className="w-3.5 h-3.5 border-2 border-emerald-500/50 border-t-emerald-500 rounded-full animate-spin mr-1.5" /> : <Play className="w-3.5 h-3.5 mr-1.5" />} Start
                  </button>
                ) : (
                  <>
                    <button
                      disabled={isProcessing || (server.nodeStatus && server.nodeStatus !== 'online')}
                      onClick={() => { handleAction('stop'); setSidebarOpen(false); }}
                      className="py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-500 font-semibold rounded-lg transition-all border border-red-500/20 flex items-center justify-center text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {isProcessing ? <div className="w-3.5 h-3.5 border-2 border-red-500/50 border-t-red-500 rounded-full animate-spin mr-1.5" /> : <Square className="w-3.5 h-3.5 mr-1.5" />} Stop
                    </button>
                    <button
                      disabled={isProcessing || (server.nodeStatus && server.nodeStatus !== 'online')}
                      onClick={() => { handleAction('kill'); setSidebarOpen(false); }}
                      className="py-1.5 bg-red-600/20 hover:bg-red-600/30 text-red-400 font-semibold rounded-lg transition-all border border-red-600/30 flex items-center justify-center text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                      title="Force Kill (SIGKILL)"
                    >
                      <Power className="w-3.5 h-3.5 mr-1.5" /> Kill
                    </button>
                  </>
                )}
                <button
                  disabled={isProcessing || (server.nodeStatus && server.nodeStatus !== 'online')}
                  onClick={() => { handleAction('restart'); setSidebarOpen(false); }}
                  className="col-span-2 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 font-medium rounded-lg transition-all border border-amber-400/25 flex items-center justify-center text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isProcessing ? <div className="w-3.5 h-3.5 border-2 border-amber-400/50 border-t-amber-400 rounded-full animate-spin mr-1.5" /> : <RefreshCw className="w-3.5 h-3.5 mr-1.5" />} Restart
                </button>
             </div>
          </div>
          
          <div className="h-px bg-gradient-to-r from-transparent via-cyan-400/20 to-transparent mb-3" />
          
          <div className="text-xs font-semibold text-cyan-300/70 mb-2 px-3 tracking-wider uppercase">Menu</div>

          {tabs.map(tab => {
             const isActive = location.pathname === tab.path || location.pathname === `${tab.path}/`;
             return (
              <Link 
                key={tab.name}
                to={tab.path}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center space-x-3 px-3 py-2.5 text-sm font-medium transition-all rounded-lg ${isActive ? 'bg-cyan-500/15 text-cyan-200 shadow-sm border border-amber-400/35' : 'text-muted-foreground hover:text-cyan-200 hover:bg-cyan-500/10 border border-transparent'}`}
              >
                <div className={`${isActive ? 'text-amber-400' : 'text-cyan-400/70'} transition-colors`}>
                  {React.cloneElement(tab.icon, { className: "w-4 h-4" })}
                </div>
                <span>{tab.name}</span>
              </Link>
            );
          })}
          
          <div className="h-px bg-gradient-to-r from-transparent via-white/10 to-transparent my-4" />
          
          <div className="text-xs font-semibold text-muted-foreground mb-2 px-3 tracking-wider uppercase">Navigation</div>

          {navTabs.map(tab => {
             return (
              <Link 
                key={tab.name}
                to={tab.path}
                onClick={() => setSidebarOpen(false)}
                className="flex items-center space-x-3 px-3 py-2.5 text-sm font-medium transition-all rounded-lg text-muted-foreground hover:text-foreground-muted hover:bg-white/[0.05] border border-transparent"
              >
                <div className="text-muted-foreground transition-colors">
                  {React.cloneElement(tab.icon, { className: "w-4 h-4" })}
                </div>
                <span>{tab.name}</span>
              </Link>
            );
          })}
        </div>
      </div>

      <div className="flex-1 flex flex-col h-full bg-transparent overflow-hidden relative isolate">
        {/* Minimal Mobile Header (Only visible on small screens) */}
        <div className="md:hidden flex items-center justify-between p-3 bg-black/40 backdrop-blur-2xl border-b border-border shrink-0 z-20 shadow-[0_10px_30px_-15px_rgba(0,0,0,0.5)] relative">
          <button 
            onClick={() => setSidebarOpen(true)}
            className="p-1.5 bg-muted hover:bg-white/[0.08] border border-border-subtle shadow-sm rounded-lg text-muted-foreground hover:text-foreground transition-all flex items-center justify-center"
          >
            <Menu size={18} />
          </button>
          <div className="flex items-center space-x-2 shrink-0">
             <span className="flex h-2 w-2 relative shrink-0">
                {server.status === 'online' && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>}
                <span className={`relative inline-flex rounded-full h-2 w-2 ${server.status === 'online' ? 'bg-emerald-500' : 'bg-zinc-600'}`}></span>
             </span>
             <span className="text-xs font-medium text-muted-foreground capitalize flex">{server.status}</span>
          </div>
        </div>

<div className="flex-1 relative flex flex-col min-h-0 bg-transparent">
        {((server.nodeStatus && server.nodeStatus !== "online") || actionError) && (
          <div className="mx-4 mt-3 px-4 py-3 rounded-xl border border-amber-400/40 bg-amber-500/10 text-amber-100 flex flex-wrap items-center justify-between gap-3 text-xs z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="leading-relaxed">
                {actionError || `Host node "${server.nodeName || server.nodeId}" (${server.nodeLocation || "Remote"}) is currently ${server.nodeStatus}. Server management will resume automatically when the node daemon reconnects.`}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link to="/nodes" className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 font-semibold transition-colors">
                View Nodes
              </Link>
              {actionError && (
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="p-1 text-amber-200/70 hover:text-white"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
        <div className="flex-1 flex flex-col relative overflow-hidden bg-transparent min-h-0">
           <Routes>
             <Route path="/" element={<ServerConsole serverId={id!} server={server} />} />
             <Route path="/properties" element={<ServerProperties serverId={id!} />} />
             <Route path="/files" element={<FileManager serverId={id!} />} />
             <Route path="/sftp" element={<ServerSFTP serverId={id!} server={server} />} />
             <Route path="/subusers" element={<SubUsersManager serverId={id!} />} />
             <Route path="/settings" element={<ServerSettings serverId={id!} server={server} />} />
             <Route path="/backup" element={<ServerBackups serverId={id!} />} />
             <Route path="/plugins" element={<PluginManager serverId={id!} server={server} />} />
             <Route path="/mods" element={<ModManager serverId={id!} server={server} />} />
             {enablePinggy !== false && <Route path="/pinggy" element={<PinggyTunnel serverId={id!} defaultPort={Number(server.port) || 25565} />} />}
             {enablePlayit && <Route path="/playit" element={<PlayitTunnel serverId={id!} />} />}
           </Routes>
        </div>
      </div>

      </div>

      <AnimatePresence>
        {showRamWarning && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-[#121214] border border-red-500/30 shadow-2xl shadow-red-500/10 rounded-2xl p-6 max-w-md w-full relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-red-500 to-amber-500" />
              <div className="flex items-start mb-4">
                <div className="bg-red-500/10 p-3 rounded-full mr-4">
                  <AlertTriangle className="w-6 h-6 text-red-500" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-foreground mb-1">High RAM Allocation</h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    This instance is configured to use up to <strong className="text-foreground">{server?.ram}GB</strong> of RAM, but this system only has <strong className="text-foreground">{totalSystemRam.toFixed(1)}GB</strong> physically available. 
                  </p>
                  <p className="text-muted-foreground text-sm leading-relaxed mt-2">
                    The container uses memory on-demand, but if actual memory usage exceeds the host's physical RAM, the server will crash/be terminated by the OS.
                  </p>
                </div>
              </div>
              <div className="flex justify-end space-x-3 mt-6">
                <button
                  onClick={() => setShowRamWarning(false)}
                  className="px-4 py-2 bg-muted hover:bg-muted-hover text-foreground font-medium rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowRamWarning(false);
                    executeAction('start');
                  }}
                  className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 font-bold rounded-xl transition-colors border border-red-500/30"
                >
                  Start Anyway
                </button>
              </div>
            </motion.div>
                {(isProcessing) && <LoadingOverlay />}
    </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

