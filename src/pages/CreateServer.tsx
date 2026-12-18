import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import axios from "axios";
import CategorizedVersionDropdown from "../components/CategorizedVersionDropdown";
import { getJavaVersionForMinecraft } from "../utils/minecraftJava";
import {
  ArrowLeft, Server, AlertTriangle, AlignLeft, MemoryStick as MemoryStickIcon,
  Cpu, Zap, Sparkles, HardDrive, Globe, User, Radio, GitBranch, Check,
  ChevronDown, Search, Rocket, SlidersHorizontal, FastForward, Network,
  Wrench, Feather, Info, Code2, TerminalSquare, Lock
} from "lucide-react";

const pageStyles = `
  .deploy-theme {
    background: #040b14; color: #f8fafc; font-family: 'IBM Plex Sans', sans-serif;
    min-height: 100vh;
  }
  .deploy-theme .font-display { font-family: 'Chakra Petch', sans-serif; }
  .deploy-theme .font-mono { font-family: 'IBM Plex Mono', monospace; }
  
  .deploy-theme .bg-grid {
    position: fixed; inset: 0; z-index: 0; pointer-events: none;
    background-image: linear-gradient(rgba(34,211,238,.05) 1px, transparent 1px),
                      linear-gradient(90deg, rgba(59,130,246,.045) 1px, transparent 1px);
    background-size: 56px 56px;
    mask-image: radial-gradient(ellipse 95% 70% at 50% 0%, #000 25%, transparent 78%);
    -webkit-mask-image: radial-gradient(ellipse 95% 70% at 50% 0%, #000 25%, transparent 78%);
  }
  .deploy-theme .scanline {
    position: fixed; left: 0; right: 0; height: 140px; top: -140px; z-index: 1; pointer-events: none;
    background: linear-gradient(to bottom, transparent, rgba(251,191,36,.04), transparent);
    animation: scan 10s linear infinite;
  }
  @keyframes scan { to { top: 100vh; } }
  .deploy-theme .noise {
    position: fixed; inset: 0; z-index: 60; pointer-events: none; opacity: .025;
    background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
  }
  
  .deploy-theme .corner { position: absolute; width: 12px; height: 12px; }
  .deploy-theme .c-tl { top: -1px; left: -1px; border-top: 2px solid #22d3ee; border-left: 2px solid #22d3ee; }
  .deploy-theme .c-tr { top: -1px; right: -1px; border-top: 2px solid #fbbf24; border-right: 2px solid #fbbf24; }
  .deploy-theme .c-bl { bottom: -1px; left: -1px; border-bottom: 2px solid #10b981; border-left: 2px solid #10b981; }
  .deploy-theme .c-br { bottom: -1px; right: -1px; border-bottom: 2px solid #3b82f6; border-right: 2px solid #3b82f6; }

  .deploy-theme .inp {
    width: 100%; background: #040d18; border: 1px solid rgba(34,211,238,.25); padding: .85rem 1rem; color: #f8fafc; outline: none; transition: border-color .25s, box-shadow .25s; font-size: .95rem;
  }
  .deploy-theme .inp::placeholder { color: rgba(125,211,252,.45); }
  .deploy-theme .inp:focus { border-color: #fbbf24; box-shadow: 0 0 0 1px rgba(251,191,36,.45), 0 0 18px rgba(34,211,238,.18); }
  
  .deploy-theme .sel-card {
    position: relative; background: #061322; border: 1px solid rgba(34,211,238,.2); cursor: pointer; transition: all .28s cubic-bezier(.16,1,.3,1); overflow: hidden;
  }
  .deploy-theme .sel-card:hover { transform: translateY(-3px); border-color: rgba(34,211,238,.55); }
  .deploy-theme .sel-card.selected { border-color: #fbbf24; background: #081b2e; box-shadow: 0 0 0 1px #fbbf24, 0 14px 40px -14px rgba(34,211,238,.35); }
  .deploy-theme .sel-card .tick {
    position: absolute; top: 8px; right: 8px; width: 18px; height: 18px; background: linear-gradient(135deg, #fbbf24, #22d3ee); color: #040b14; display: flex; align-items: center; justify-content: center; opacity: 0; transform: scale(.3); transition: all .3s cubic-bezier(.34,1.56,.64,1);
  }
  .deploy-theme .sel-card.selected .tick { opacity: 1; transform: scale(1); }
  .deploy-theme .soft-card .ic { color: #38bdf8; transition: all .3s; }
  .deploy-theme .soft-card:hover .ic { color: #fbbf24; }
  .deploy-theme .soft-card.selected .ic { color: #fbbf24; filter: drop-shadow(0 0 8px rgba(251,191,36,.55)); }

  .deploy-theme .btn-white { position: relative; overflow: hidden; background: linear-gradient(135deg, #fbbf24 0%, #22d3ee 55%, #10b981 100%); color: #040b14; border: 1px solid rgba(251,191,36,.4); }
  .deploy-theme .btn-white::before { content: ''; position: absolute; inset: 0; background: linear-gradient(135deg, #2563eb 0%, #06b6d4 55%, #10b981 100%); transform: translateY(101%); transition: transform .35s cubic-bezier(.16,1,.3,1); }
  .deploy-theme .btn-white:hover:not(:disabled)::before { transform: translateY(0); }
  .deploy-theme .btn-white > * { position: relative; z-index: 1; transition: color .35s; }
  .deploy-theme .btn-white:hover:not(:disabled) > * { color: #ffffff; }
  .deploy-theme .btn-white:disabled { opacity: .35; cursor: not-allowed; }
  
  .deploy-theme .btn-ghost { background: transparent; border: 1px solid rgba(34,211,238,.25); color: #7dd3fc; transition: all .25s; }
  .deploy-theme .btn-ghost:hover:not(:disabled) { border-color: #fbbf24; color: #fbbf24; }
  .deploy-theme .btn-ghost:disabled { opacity: .3; cursor: not-allowed; }

  .deploy-theme .dot { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; border: 1px solid rgba(34,211,238,.25); background: #071422; font-size: 12px; color: #7dd3fc; transition: all .35s cubic-bezier(.16,1,.3,1); }
  .deploy-theme .dot.active { border-color: #fbbf24; color: #fbbf24; box-shadow: 0 0 0 1px #fbbf24, 0 0 22px -4px rgba(34,211,238,.55); }
  .deploy-theme .dot.done { background: linear-gradient(135deg, #10b981, #22d3ee); color: #040b14; border-color: #34d399; }
  .deploy-theme .conn-fill { height: 100%; background: linear-gradient(90deg, #3b82f6, #10b981, #fbbf24); width: 0; transition: width .5s cubic-bezier(.16,1,.3,1); }
  
  .deploy-theme .anim-forward { animation: sR .5s cubic-bezier(.16,1,.3,1); }
  .deploy-theme .anim-back { animation: sL .5s cubic-bezier(.16,1,.3,1); }
  @keyframes sR { from { opacity: 0; transform: translateX(46px); } to { opacity: 1; transform: translateX(0); } }
  @keyframes sL { from { opacity: 0; transform: translateX(-46px); } to { opacity: 1; transform: translateX(0); } }
  
  .deploy-theme .pulse-dot { animation: pd 2.4s infinite; }
  @keyframes pd { 0%, 100% { box-shadow: 0 0 0 0 rgba(16,185,129,.45); } 50% { box-shadow: 0 0 0 6px rgba(16,185,129,0); } }
`;

const RAM = [
  {v:1,label:'Small Testing Server'},{v:2,label:'Small Testing Server'},{v:4,label:'Starter Survival'},
  {v:8,label:'Medium Survival Server'},{v:16,label:'Large Community Server'},
  {v:24,label:'Heavy Modpack Server'},{v:32,label:'High-Traffic Network'},
  {v:48,label:'Enterprise Workload'},{v:64,label:'Extreme Performance'},
];
const CPU_MAP: Record<number, number> = {1:100,2:100,4:150,8:200,16:300,24:400,32:500,48:700,64:800};

const MINECRAFT_SOFTWARE = [
  {id:'paper',name:'Paper',desc:'High Performance',icon: Zap},
  {id:'spigot',name:'Spigot',desc:'Classic Plugins',icon: Wrench},
  {id:'fabric',name:'Fabric',desc:'Lightweight Mods',icon: Feather},
  {id:'forge',name:'Forge',desc:'Classic Modpack',icon: Wrench},
  {id:'bungeecord',name:'BungeeCord',desc:'Classic Proxy',icon: Network},
  {id:'velocity',name:'Velocity',desc:'Next-gen Proxy',icon: FastForward}
];

const APPLICATION_SOFTWARE = [
  {id:'nodejs',name:'Node.js',desc:'JS / TS Runtime & Discord Bots',icon: Code2},
  {id:'python',name:'Python',desc:'Python 3.x Runtime & Scripts',icon: TerminalSquare}
];

const SOFTWARE = [...MINECRAFT_SOFTWARE, ...APPLICATION_SOFTWARE];

const STEPS = ['IDENTITY','RESOURCES','ACCESS','SOFTWARE','REVIEW'];

// Custom Dropdown Component
function CustomDropdown({ value, options, onChange, renderValue, renderOption, placeholder }: any) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [wrapperRef]);

  const filtered = options.filter((o: any) => 
    (o.label || o.name || o.value || o.v || '').toString().toLowerCase().includes(search.toLowerCase())
  );
  
  const selected = options.find((o: any) => (o.value || o.v) === value);

  return (
    <div className="relative" ref={wrapperRef}>
      <button 
        type="button" 
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-3 inp text-left !py-3 bg-[#0e0e0e]"
      >
        <span className="flex items-center gap-3 min-w-0">
          {selected ? renderValue(selected) : <span className="text-[#4c4c4c]">{placeholder}</span>}
        </span>
        <ChevronDown className={`w-4 h-4 text-[#4c4c4c] transition-transform duration-300 shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>
      
      {open && (
        <div className="absolute z-50 mt-2 w-full bg-[#0b0b0b] border border-[#232323] shadow-2xl shadow-black/70">
          <div className="p-2 border-b border-[#232323]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#4c4c4c]" />
              <input 
                autoFocus
                className="w-full bg-[#050505] border border-[#232323] pl-8 pr-2 py-2 text-sm outline-none focus:border-white transition-colors text-white" 
                placeholder="Search..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="max-h-52 overflow-y-auto p-1">
            {filtered.length > 0 ? filtered.map((o: any, i: number) => {
               const val = o.value || o.v;
               const isSel = val === value;
               return (
                 <div key={i} onClick={() => { onChange(val); setOpen(false); setSearch(''); }}>
                   {renderOption(o, isSel)}
                 </div>
               );
            }) : <p className="px-3 py-3 text-[11px] text-[#4c4c4c] font-mono">NO RESULTS</p>}
          </div>
        </div>
      )}
    </div>
  );
}

const getInitials = (name: string) => name ? name.slice(0, 2).toUpperCase() : '??';

import { useSettings } from '../context/SettingsContext';

export default function CreateServer() {
  const { defaultRuntime, isDevPanel } = useSettings();
  const navigate = useNavigate();
  const { user } = useAuth();
  
  // Data
  const [nodes, setNodes] = useState<any[]>([]);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [schedulePreview, setSchedulePreview] = useState<any>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [versions, setVersions] = useState<string[]>([]);
  
  // Form State
  const [currentStep, setCurrentStep] = useState(0);
  const [maxVisited, setMaxVisited] = useState(0);
  const [deployed, setDeployed] = useState(false);
  const [deployProgress, setDeployProgress] = useState(0);
  const [nameError, setNameError] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [deployError, setDeployError] = useState<string | null>(null);
  const [dir, setDir] = useState('forward');
  
  const [portStatus, setPortStatus] = useState('idle'); // 'idle', 'checking', 'used', 'available', 'invalid', 'error'
  const portCheckIdRef = useRef(0);
  
  const [state, setState] = useState({
    name: '', desc: '', ram: 4, cpu: 150, disk: 10, ip: '', port: 25565, runtimeType: defaultRuntime || 'docker', 
    owner: user?.id || '', node: '', allocationId: '', schedulingMode: 'auto' as 'auto' | 'manual', location: 'any',
    software: 'paper', version: '26.3', auto: true
  });

  useEffect(() => {
    if (defaultRuntime) {
      setState(s => ({ ...s, runtimeType: defaultRuntime }));
    }
  }, [defaultRuntime]);

  useEffect(() => {
    if (!isDevPanel && defaultRuntime) {
      setState(s => ({ ...s, runtimeType: defaultRuntime }));
    }
  }, [isDevPanel, defaultRuntime]);

  useEffect(() => {
    if (currentStep < 2) return;
    if (state.schedulingMode === 'auto') {
      setPortStatus('available');
      return;
    }
    
    if (!state.port || state.port <= 0 || state.port > 65535) {
      setPortStatus('invalid');
      return;
    }
    
    const checkId = ++portCheckIdRef.current;
    setPortStatus('checking');
    
    const timer = setTimeout(() => {
      const nodeParam = state.node ? `&nodeId=${encodeURIComponent(state.node)}` : '';
      axios.get(`/api/servers/check-port?port=${state.port}${nodeParam}`)
        .then(res => {
          if (checkId === portCheckIdRef.current) {
            setPortStatus(res.data.inUse ? 'used' : 'available');
          }
        })
        .catch(() => {
          if (checkId === portCheckIdRef.current) {
            setPortStatus('error');
          }
        });
    }, 400);
    
    return () => clearTimeout(timer);
  }, [state.port, state.node, state.schedulingMode, currentStep]);

  useEffect(() => {
    if (state.schedulingMode !== 'auto') return;
    let cancelled = false;
    setPreviewLoading(true);
    axios.post('/api/nodes/schedule-preview', {
      ramGb: state.ram,
      diskGb: state.disk,
      location: state.location,
    }).then(res => {
      if (!cancelled) {
        setSchedulePreview(res.data);
      }
    }).catch(() => {
      if (!cancelled) setSchedulePreview(null);
    }).finally(() => {
      if (!cancelled) setPreviewLoading(false);
    });
    return () => { cancelled = true; };
  }, [state.schedulingMode, state.ram, state.disk, state.location]);

  useEffect(() => {
    if (!state.node) {
      setAllocations([]);
      return;
    }
    axios.get(`/api/nodes/${state.node}/allocations`)
      .then(res => {
        const list = Array.isArray(res.data) ? res.data : [];
        setAllocations(list);
      })
      .catch(() => setAllocations([]));
  }, [state.node]);

  useEffect(() => {
    // Add custom font link
    const link1 = document.createElement("link");
    link1.href = "https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500&display=swap";
    link1.rel = "stylesheet";
    document.head.appendChild(link1);
    
    axios.get("/api/nodes").then((res) => {
      const list = Array.isArray(res.data) ? res.data : [];
      setNodes(list);
      if (list.length > 0 && !state.node) {
        const preferred = list.find((n: any) => n.status === 'online') || list[0];
        setState(s => ({ ...s, node: preferred.id }));
      }
    }).catch(() => {});
    
    if (user?.role === "admin" || user?.role === "owner") {
      axios.get("/api/auth/users").then((res) => setUsers(res.data)).catch(() => {});
    }
    
    return () => {
      document.head.removeChild(link1);
    };
  }, []);

  useEffect(() => {
    setState(s => ({ ...s, version: '' }));
    axios.get(`/api/system/versions?type=${state.software}`).then((res) => {
      const v = Array.isArray(res.data) ? res.data : (res.data.versions || []);
      setVersions(v);
      if (v.length > 0) {
        setState(s => ({ ...s, version: v[0] }));
      }
    }).catch(() => {
      setVersions(['latest']);
      setState(s => ({ ...s, version: 'latest' }));
    });
  }, [state.software]);

  const updateState = (key: string, val: any) => {
    setState(prev => ({ ...prev, [key]: val }));
  };

  const handleRamClick = (ramVal: number) => {
    let newCpu = state.cpu;
    if (state.auto) {
      newCpu = CPU_MAP[ramVal] || 100;
    }
    setState(prev => ({ ...prev, ram: ramVal, cpu: newCpu }));
  };

  const handleAutoToggle = () => {
    const nextAuto = !state.auto;
    setState(prev => ({ 
      ...prev, 
      auto: nextAuto, 
      cpu: nextAuto ? (CPU_MAP[prev.ram] || 100) : prev.cpu 
    }));
  };

  const [isCheckingPort, setIsCheckingPort] = useState(false); // Kept for type compatibility if used elsewhere
  const validateStep = async () => {
    setStepError(null);
    if (currentStep === 0 && !state.name.trim()) {
      setNameError(true);
      setStepError("Instance name is required before continuing.");
      return false;
    }
    
    if (currentStep === 2) {
      if (state.schedulingMode === 'auto') {
        if (schedulePreview && !schedulePreview.scheduled) {
          setStepError(schedulePreview.reason || "No online node matches your resource & location criteria.");
          return false;
        }
        return true;
      }

      const chosenNode = nodes.find((n: any) => n.id === state.node);
      if (chosenNode && chosenNode.status !== 'online') {
        setStepError(`Node "${chosenNode.name}" is currently ${chosenNode.status}. Choose an online node or switch to Auto-Schedule.`);
        return false;
      }

      if (!state.port || state.port <= 0 || state.port > 65535) {
        setStepError("Please enter a valid Server Port (1-65535).");
        return false;
      }
      if (portStatus === 'used') {
        setStepError("Port is already in use on this node.");
        return false;
      }
      if (portStatus === 'checking') {
        return false;
      }
      if (portStatus === 'error') {
        setStepError("Could not verify this port. Try again.");
        return false;
      }
    }
    return true;
  };

  const showStep = (n: number) => {
    setStepError(null);
    setDeployError(null);
    setDir(n > currentStep ? 'forward' : 'back');
    setCurrentStep(n);
    setMaxVisited(Math.max(maxVisited, n));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNext = async () => {
    const isValid = await validateStep();
    if (!isValid) return;
    if (currentStep < STEPS.length - 1) {
      showStep(currentStep + 1);
    } else {
      launch();
    }
  };
  
  const launch = async () => {
    if (deployed) return;
    setDeployError(null);
    setDeployProgress(1); // shows the progress block
    
    // Fake progress interval
    const iv = setInterval(() => {
      setDeployProgress(p => Math.min(90, p + Math.random() * 8 + 2));
    }, 280);
    
    try {
      const payload: any = {
        name: state.name,
        description: state.desc,
        ram: state.ram,
        cpuLimit: state.cpu,
        diskLimit: state.disk,
        ipAlias: state.ip,
        type: state.software,
        version: state.version,
        ownerId: state.owner || user?.id,
        runtimeType: state.runtimeType,
        schedulingMode: state.schedulingMode,
        location: state.location,
      };
      if (state.schedulingMode === 'manual') {
        payload.nodeId = state.node;
        payload.port = state.port;
        if (state.allocationId) payload.allocationId = state.allocationId;
      } else if (schedulePreview?.allocation?.port) {
        payload.port = schedulePreview.allocation.port;
      } else {
        payload.port = state.port;
      }
      await axios.post("/api/servers", payload);
      
      clearInterval(iv);
      setDeployProgress(100);
      
      setTimeout(() => {
        setDeployed(true);
      }, 500);
      
      setTimeout(() => {
        navigate("/servers");
      }, 2500);
      
    } catch (e: any) {
      clearInterval(iv);
      setDeployProgress(0);
      setDeployError(e.response?.data?.error || "Failed to deploy container");
    }
  };

  const renderReviewRow = (k: string, v: string) => (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="text-[#4c4c4c] tracking-widest text-[11px] font-mono">{k}</span>
      <span className="text-white text-right truncate font-mono">{v}</span>
    </div>
  );

  return (
    <div className="deploy-theme">
      <style dangerouslySetInnerHTML={{ __html: pageStyles }} />
      <div className="noise"></div>
      <div className="bg-grid"></div>
      <div className="scanline"></div>
      
      {/* Progress Line */}
      <div 
        style={{ 
          position: 'fixed', top: 0, left: 0, height: '3px', width: '100%', zIndex: 100, 
          background: 'linear-gradient(90deg, #3b82f6, #10b981, #22d3ee, #fbbf24)', transformOrigin: 'left', 
          transform: `scaleX(${(currentStep + 1) / STEPS.length})`, 
          boxShadow: '0 0 12px rgba(34,211,238,.7)', transition: 'transform .5s cubic-bezier(.16,1,.3,1)' 
        }} 
      />

      <div className="relative z-10">
        <nav className="sticky top-0 z-50 border-b border-cyan-500/20 bg-[#040e1a]/90 backdrop-blur-md">
          <div className="max-w-3xl mx-auto px-5 h-16 flex items-center justify-between">
            <button onClick={() => navigate('/servers')} className="flex items-center gap-2 font-mono text-[11px] tracking-widest text-cyan-300 hover:text-amber-300 transition-colors border border-cyan-500/25 px-3 py-1.5">
              <ArrowLeft className="w-3.5 h-3.5" /> INSTANCES
            </button>
            <a href="#" onClick={(e) => { e.preventDefault(); navigate('/servers'); }} className="flex items-center gap-3 group">
              <span className="font-display font-bold text-lg tracking-wide text-white">TIGERGP <span className="text-amber-300 font-medium">PANEL</span></span>
              <div className="w-7 h-7 bg-gradient-to-tr from-blue-500 via-cyan-400 to-amber-400 flex items-center justify-center group-hover:rotate-45 transition-transform duration-500">
                <div className="w-3.5 h-3.5 bg-[#040b14]"></div>
              </div>
            </a>
          </div>
        </nav>

        <main className="max-w-3xl mx-auto px-5 pt-12 pb-16">
          <header className="mb-10">
            <p className="font-mono text-[11px] tracking-[0.3em] text-cyan-300 mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full pulse-dot"></span> NEW CONTAINER
            </p>
            <h1 className="font-display font-bold tracking-tight text-4xl md:text-5xl bg-gradient-to-r from-white via-cyan-200 to-amber-300 bg-clip-text text-transparent">DEPLOY INSTANCE</h1>
          </header>

          {/* Stepper */}
          <div className="mb-4">
            <div className="flex items-start">
              {STEPS.map((s, i) => (
                <React.Fragment key={i}>
                  <div className="flex flex-col items-center flex-shrink-0" style={{ width: '56px' }}>
                    <button 
                      type="button" 
                      onClick={() => { if (i <= maxVisited && i !== currentStep && !deployed) showStep(i); }}
                      className={`dot font-mono ${i < currentStep ? 'done' : i === currentStep ? 'active' : ''}`}
                    >
                      {i < currentStep ? <Check className="w-4 h-4 stroke-[3]" /> : String(i + 1).padStart(2, '0')}
                    </button>
                    <span className="hidden sm:block mt-2 font-mono text-[9px] tracking-widest text-cyan-300/70 text-center">
                      {s}
                    </span>
                  </div>
                  {i < STEPS.length - 1 && (
                    <div className="flex-1 h-px bg-cyan-500/20 mt-[19px] mx-1">
                      <div className="conn-fill" style={{ width: i < currentStep ? '100%' : '0%' }}></div>
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
            <p className="sm:hidden mt-4 font-mono text-[11px] tracking-widest text-cyan-300 text-center">
              STEP {currentStep + 1} OF {STEPS.length} — {STEPS[currentStep]}
            </p>
          </div>

          <div className="relative border border-cyan-500/25 bg-[#071422]/90 p-6 md:p-9 mt-6">
            <span className="corner c-tl"></span><span className="corner c-tr"></span>
            <span className="corner c-bl"></span><span className="corner c-br"></span>

            <div className={`${dir === 'forward' ? 'anim-forward' : 'anim-back'}`}>
              
              {/* STEP 1: IDENTITY */}
              {currentStep === 0 && (
                <div className="step-content">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="font-mono text-xs text-[#4c4c4c]">01</span>
                    <h2 className="font-display font-bold tracking-wide text-sm">IDENTITY</h2>
                    <span className="flex-1 h-px bg-[#232323]"></span>
                  </div>
                  
                  <label className="flex items-center gap-2 text-sm text-[#8f8f8f] mb-2.5">
                    <Server className="w-4 h-4" /> Instance Name <span className="text-white">*</span>
                  </label>
                  <input 
                    type="text" 
                    className={`inp ${nameError ? 'border-theme-500' : ''}`} 
                    placeholder="e.g. Production Survival" 
                    value={state.name}
                    onChange={(e) => { updateState('name', e.target.value); setNameError(false); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleNext(); } }}
                  />
                  {nameError && (
                    <p className="mt-2 text-xs text-theme-400 font-mono flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" /> Instance name is required.
                    </p>
                  )}

                  <label className="flex items-center gap-2 text-sm text-[#8f8f8f] mb-2.5 mt-7">
                    <AlignLeft className="w-4 h-4" /> Description
                  </label>
                  <textarea 
                    className="inp" 
                    style={{ resize: 'vertical', minHeight: '96px', fontFamily: '"IBM Plex Sans", sans-serif' }}
                    placeholder="Short description of this server (optional)"
                    value={state.desc}
                    onChange={(e) => updateState('desc', e.target.value)}
                  />
                  <p className="text-[11px] text-[#4c4c4c] mt-2 mb-7 font-mono">Helps your team identify this instance later.</p>

                  <label className="flex items-center justify-between text-sm text-[#8f8f8f] mb-2.5">
                    <span className="flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-theme-400" /> Execution Runtime
                    </span>
                    {!isDevPanel ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] font-mono font-medium uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/25">
                        <Lock className="w-3 h-3" /> Main Panel (Locked)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] font-mono font-medium uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
                        <SlidersHorizontal className="w-3 h-3" /> Dev Panel (Unlocked)
                      </span>
                    )}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={!isDevPanel}
                      onClick={() => {
                        if (isDevPanel) updateState('runtimeType', 'docker');
                      }}
                      className={`sel-card p-4 text-left flex flex-col justify-between transition-all ${
                        state.runtimeType === 'docker' ? 'selected' : ''
                      } ${
                        !isDevPanel
                          ? state.runtimeType === 'docker'
                            ? 'cursor-not-allowed opacity-95 border-theme-500/40 bg-theme-500/5'
                            : 'cursor-not-allowed opacity-35 filter grayscale pointer-events-none border-dashed border-[#232323]'
                          : 'cursor-pointer hover:border-theme-500/50'
                      }`}
                    >
                      <span className="tick"><Check className="w-3 h-3 stroke-[3]" /></span>
                      <div>
                        <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                          Docker Container
                          {state.runtimeType === 'docker' && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono uppercase flex items-center gap-1 ${
                              !isDevPanel 
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' 
                                : 'bg-theme-500 text-white'
                            }`}>
                              {!isDevPanel && <Lock className="w-2.5 h-2.5" />}
                              {isDevPanel ? 'Active' : 'Installed Runtime'}
                            </span>
                          )}
                          {!isDevPanel && state.runtimeType !== 'docker' && (
                            <span className="text-[9px] bg-zinc-800 text-zinc-500 px-1.5 py-0.5 rounded font-mono uppercase">
                              Disabled on Main
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8f8f8f] mt-1">
                          Isolated sandbox environment with full resource limits and terminal support.
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={!isDevPanel}
                      onClick={() => {
                        if (isDevPanel) updateState('runtimeType', 'local');
                      }}
                      className={`sel-card p-4 text-left flex flex-col justify-between transition-all ${
                        state.runtimeType === 'local' ? 'selected' : ''
                      } ${
                        !isDevPanel
                          ? state.runtimeType === 'local'
                            ? 'cursor-not-allowed opacity-95 border-amber-500/40 bg-amber-500/5'
                            : 'cursor-not-allowed opacity-35 filter grayscale pointer-events-none border-dashed border-[#232323]'
                          : 'cursor-pointer hover:border-amber-500/50'
                      }`}
                    >
                      <span className="tick"><Check className="w-3 h-3 stroke-[3]" /></span>
                      <div>
                        <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                          Local Process (Node.js)
                          {state.runtimeType === 'local' && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono uppercase flex items-center gap-1 ${
                              !isDevPanel 
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' 
                                : 'bg-amber-500 text-black'
                            }`}>
                              {!isDevPanel && <Lock className="w-2.5 h-2.5" />}
                              {isDevPanel ? 'Active' : 'Installed Runtime'}
                            </span>
                          )}
                          {!isDevPanel && state.runtimeType !== 'local' && (
                            <span className="text-[9px] bg-zinc-800 text-zinc-500 px-1.5 py-0.5 rounded font-mono uppercase">
                              Disabled on Main
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#8f8f8f] mt-1">
                          Direct system process execution. Ideal for environments without Docker daemon.
                        </div>
                      </div>
                    </button>
                  </div>
                  {!isDevPanel ? (
                    <div className="mt-2.5 p-3 rounded-xl bg-zinc-950/80 border border-amber-500/25 text-[11px] text-zinc-400 flex items-start gap-2.5 font-mono">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="text-zinc-200 font-semibold">Fixed Installation Runtime:</span>
                        <p className="mt-0.5 text-zinc-400 leading-relaxed">
                          Runtime selection is disabled on the Main Panel (locked to <strong className="text-amber-300 uppercase">{state.runtimeType === 'local' ? 'Local Process' : 'Docker Container'}</strong>). It can only be changed during initial installation or reinstallation (<code className="text-zinc-300">bash install.sh</code>), or switched inside the Developer Panel (Port 3000).
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#4c4c4c] mt-2 font-mono">Select how this unit will be executed on the host (Developer Panel unlocked).</p>
                  )}
                </div>
              )}

              {/* STEP 2: RESOURCES */}
              {currentStep === 1 && (
                <div className="step-content">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="font-mono text-xs text-[#4c4c4c]">02</span>
                    <h2 className="font-display font-bold tracking-wide text-sm">RESOURCES</h2>
                    <span className="flex-1 h-px bg-[#232323]"></span>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-[#8f8f8f] mb-4">
                    <MemoryStickIcon className="w-4 h-4" /> RAM Allocation (GB)
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {RAM.map(r => (
                      <button 
                        key={r.v} 
                        type="button" 
                        onClick={() => handleRamClick(r.v)}
                        className={`sel-card p-4 text-left ${r.v === state.ram ? 'selected' : ''}`}
                      >
                        <span className="tick"><Check className="w-3 h-3 stroke-[3]" /></span>
                        <div className="font-display font-bold text-2xl text-white">
                          {r.v}<span className="text-sm text-[#8f8f8f] ml-1">GB</span>
                        </div>
                        <div className="text-[11px] text-[#8f8f8f] mt-1.5 leading-snug">{r.label}</div>
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mt-8">
                    <div>
                      <label className="flex items-center gap-2 text-sm text-[#8f8f8f] mb-2.5">
                        <Cpu className="w-4 h-4" /> CPU Limit (%)
                      </label>
                      <div className="flex gap-2.5">
                        <div className="relative flex-1">
                          <input 
                            type="number" min="10" 
                            className="inp font-mono pr-10" 
                            value={state.cpu}
                            onChange={(e) => { updateState('cpu', Number(e.target.value)); updateState('auto', false); }}
                          />
                          <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#4c4c4c] font-mono text-sm">%</span>
                        </div>
                        <button 
                          type="button" 
                          onClick={handleAutoToggle}
                          className={`px-4 py-3 font-display font-bold text-sm tracking-widest transition-all flex items-center gap-2 whitespace-nowrap border ${state.auto ? 'bg-white text-black border-white' : 'bg-transparent text-[#8f8f8f] border-[#232323]'}`}
                        >
                          {state.auto ? <><Zap className="w-4 h-4" /> AUTO</> : <><SlidersHorizontal className="w-4 h-4" /> MANUAL</>}
                        </button>
                      </div>
                      <p className={`text-[11px] mt-2.5 font-mono flex items-center gap-1.5 ${state.auto ? 'text-[#8f8f8f]' : 'text-[#4c4c4c]'}`}>
                        {state.auto 
                          ? <><Sparkles className="w-3.5 h-3.5" /> Auto-optimized for {state.ram}GB</> 
                          : <><SlidersHorizontal className="w-3.5 h-3.5" /> Manual override active</>
                        }
                      </p>
                    </div>

                    <div>
                      <label className="flex items-center gap-2 text-sm text-[#8f8f8f] mb-2.5">
                        <HardDrive className="w-4 h-4" /> Disk Limit (GB)
                      </label>
                      <input 
                        type="number" min="1" 
                        className="inp font-mono" 
                        value={state.disk}
                        onChange={(e) => updateState('disk', Number(e.target.value))}
                      />
                      <p className="text-[11px] text-[#4c4c4c] mt-2.5 font-mono flex items-center gap-1.5">
                        <Info className="w-3.5 h-3.5" /> Storage space allocated to this server.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: NETWORK & PLACEMENT */}
              {currentStep === 2 && (
                <div className="step-content">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="font-mono text-xs text-cyan-400">03</span>
                    <h2 className="font-display font-bold tracking-wide text-sm text-white">PLACEMENT, NETWORK & ACCESS</h2>
                    <span className="flex-1 h-px bg-cyan-500/20"></span>
                  </div>

                  {/* Placement Strategy Toggle */}
                  <label className="flex items-center gap-2 text-sm text-cyan-200/80 mb-2.5">
                    <Radio className="w-4 h-4 text-cyan-400" /> Placement Strategy
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
                    <button
                      type="button"
                      onClick={() => updateState('schedulingMode', 'auto')}
                      className={`sel-card p-4 text-left ${state.schedulingMode === 'auto' ? 'selected' : ''}`}
                    >
                      <span className="tick"><Check className="w-3 h-3 stroke-[3]" /></span>
                      <div className="flex items-center gap-2 font-display font-bold text-sm text-white">
                        <Sparkles className="w-4 h-4 text-amber-300" />
                        Auto-Schedule Best Node
                      </div>
                      <p className="text-[11px] text-cyan-200/65 mt-1 leading-relaxed">
                        Automatically picks the online node with the highest free RAM & disk plus an unassigned port.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateState('schedulingMode', 'manual')}
                      className={`sel-card p-4 text-left ${state.schedulingMode === 'manual' ? 'selected' : ''}`}
                    >
                      <span className="tick"><Check className="w-3 h-3 stroke-[3]" /></span>
                      <div className="flex items-center gap-2 font-display font-bold text-sm text-white">
                        <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
                        Manual Node & Port
                      </div>
                      <p className="text-[11px] text-cyan-200/65 mt-1 leading-relaxed">
                        Choose a specific cluster host and bind a dedicated IP/port allocation manually.
                      </p>
                    </button>
                  </div>

                  {state.schedulingMode === 'auto' ? (
                    <div className="mb-8 space-y-4">
                      <div>
                        <label className="flex items-center gap-2 text-sm text-cyan-200/80 mb-2">
                          <Globe className="w-4 h-4 text-emerald-400" /> Preferred Location
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {['any', ...Array.from(new Set(nodes.map((n: any) => n.location).filter(Boolean)))].map((loc: string) => (
                            <button
                              key={loc}
                              type="button"
                              onClick={() => updateState('location', loc)}
                              className={`px-3 py-1.5 font-mono text-xs uppercase tracking-wider border transition-all ${
                                state.location === loc
                                  ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                                  : 'border-cyan-500/25 bg-[#05101c] text-cyan-300/70 hover:border-cyan-400'
                              }`}
                            >
                              {loc === 'any' ? 'Any Online Region' : loc}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className={`p-4 border font-mono text-xs ${
                        previewLoading
                          ? 'border-cyan-500/30 bg-[#05101c] text-cyan-300'
                          : schedulePreview?.scheduled
                          ? 'border-emerald-400/35 bg-emerald-500/5 text-emerald-200'
                          : 'border-amber-400/40 bg-amber-500/10 text-amber-200'
                      }`}>
                        {previewLoading ? (
                          <span>Evaluating cluster capacity & unassigned ports...</span>
                        ) : schedulePreview?.scheduled ? (
                          <div className="space-y-1">
                            <div className="text-[11px] uppercase tracking-widest text-emerald-400 font-semibold">
                              Scheduler Target Locked
                            </div>
                            <div className="text-white text-sm">
                              {schedulePreview.node?.name} ({schedulePreview.node?.location}) — {schedulePreview.node?.fqdn_or_ip}:{schedulePreview.allocation?.port}
                            </div>
                            <div className="text-cyan-200/70 text-[11px]">
                              Available: {(schedulePreview.availableMemoryMb / 1024).toFixed(1)} GB RAM · {(schedulePreview.availableDiskMb / 1024).toFixed(1)} GB Disk
                            </div>
                          </div>
                        ) : (
                          <span>{schedulePreview?.reason || 'No online node matches these resource constraints.'}</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="mb-8 space-y-6">
                      <div>
                        <label className="flex items-center gap-2 text-sm text-cyan-200/80 mb-2.5">
                          <Radio className="w-4 h-4 text-cyan-400" /> Target Host Node
                        </label>
                        <CustomDropdown
                          value={state.node}
                          options={nodes.map((n: any) => ({
                            v: n.id,
                            label: `${n.name} (${n.location || 'Default'} · ${n.fqdn_or_ip || n.ip})`,
                            status: n.status || 'online',
                            freeRamGb: ((n.free_memory_mb ?? n.total_memory_mb ?? 0) / 1024).toFixed(1),
                            freePorts: n.availableAllocations ?? 0,
                          }))}
                          onChange={(v: string) => {
                            updateState('node', v);
                            updateState('allocationId', '');
                          }}
                          placeholder="Select a node..."
                          renderValue={(o: any) => (
                            <>
                              <span className={`w-2 h-2 rounded-full shrink-0 ${o.status === 'online' ? 'bg-emerald-400' : o.status === 'maintenance' ? 'bg-amber-400' : 'bg-red-400'}`} />
                              <span className="text-white truncate font-mono text-sm">{o.label}</span>
                              <span className="ml-auto text-[10px] font-mono uppercase px-1.5 py-0.5 border border-cyan-500/25 text-cyan-300 shrink-0">
                                {o.status}
                              </span>
                            </>
                          )}
                          renderOption={(o: any, sel: boolean) => (
                            <button type="button" className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 font-mono text-xs transition-colors ${sel ? 'text-white bg-cyan-500/15' : 'text-cyan-100/80 hover:bg-cyan-500/10'}`}>
                              <span className="flex items-center gap-2 truncate">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${o.status === 'online' ? 'bg-emerald-400' : o.status === 'maintenance' ? 'bg-amber-400' : 'bg-red-400'}`} />
                                <span className="truncate">{o.label}</span>
                              </span>
                              <span className="text-[10px] text-amber-300 shrink-0">
                                {o.freeRamGb}GB · {o.freePorts} ports
                              </span>
                            </button>
                          )}
                        />
                      </div>

                      {allocations.length > 0 && (
                        <div>
                          <label className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-cyan-300/80 mb-2">
                            Free Port Allocations on Node
                          </label>
                          <div className="flex flex-wrap gap-2">
                            {allocations.filter((a: any) => !a.server_id).slice(0, 12).map((alloc: any) => {
                              const active = Number(state.port) === alloc.port;
                              return (
                                <button
                                  key={alloc.id}
                                  type="button"
                                  onClick={() => {
                                    updateState('port', alloc.port);
                                    updateState('allocationId', alloc.id);
                                  }}
                                  className={`px-2.5 py-1 font-mono text-xs border transition-all ${
                                    active
                                      ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                                      : 'border-cyan-500/25 bg-[#05101c] text-cyan-200 hover:border-cyan-400'
                                  }`}
                                >
                                  {alloc.ip}:{alloc.port}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="flex items-center gap-2 text-sm text-cyan-200/80 mb-2.5">
                          <Network className="w-4 h-4 text-cyan-400" /> Server Port
                        </label>
                        <div className="relative mb-2">
                          <input 
                            type="number"
                            className={`inp font-mono ${portStatus === 'used' || portStatus === 'invalid' ? '!border-red-500/60' : portStatus === 'available' ? '!border-emerald-400/60' : ''}`}
                            placeholder="25565" 
                            value={state.port || ''}
                            onChange={e => {
                              updateState('port', e.target.value ? Number(e.target.value) : '');
                              updateState('allocationId', '');
                            }}
                          />
                          <div className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[10px] tracking-widest flex items-center">
                            {portStatus === 'checking' && <span className="text-cyan-300">CHECKING...</span>}
                            {portStatus === 'available' && <span className="text-emerald-400">AVAILABLE</span>}
                            {portStatus === 'used' && <span className="text-red-400">IN USE</span>}
                            {portStatus === 'invalid' && <span className="text-red-400">INVALID</span>}
                            {portStatus === 'error' && <span className="text-red-400">ERROR</span>}
                          </div>
                        </div>
                        <p className="text-[11px] text-cyan-300/60 font-mono">
                          {portStatus === 'used' ? "This port is already allocated on the chosen node." : portStatus === 'invalid' ? "Port must be between 1 and 65535." : "Select a pool allocation above or enter a custom port."}
                        </p>
                      </div>
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-sm text-cyan-200/80 mb-2.5">
                    <Globe className="w-4 h-4 text-blue-400" /> IP Alias
                  </label>
                  <input 
                    type="text" className="inp font-mono" placeholder="play.example.com" 
                    value={state.ip} onChange={e => updateState('ip', e.target.value)}
                  />
                  <p className="text-[11px] text-cyan-300/60 mt-2 mb-8 font-mono">Optional custom domain or subdomain used to access your server.</p>

                  {(user?.role === "admin" || user?.role === "owner") && (
                    <>
                      <label className="flex items-center gap-2 text-sm text-cyan-200/80 mb-2.5">
                        <User className="w-4 h-4 text-amber-300" /> Assign Server Owner
                      </label>
                      <CustomDropdown
                        value={state.owner}
                        options={users.map(u => ({ v: u.id, name: u.username, tag: u.role, role: u.role }))}
                        onChange={(v: string) => updateState('owner', v)}
                        placeholder="Select an owner..."
                        renderValue={(o: any) => (
                          <>
                            <span className="w-8 h-8 rounded-full border border-cyan-500/30 bg-[#05101c] flex items-center justify-center font-display font-bold text-[11px] text-amber-300 shrink-0">
                              {getInitials(o.name)}
                            </span>
                            <span className="truncate text-white font-mono text-sm">{o.name} <span className="text-cyan-300/70">({o.tag})</span></span>
                          </>
                        )}
                        renderOption={(o: any, sel: boolean) => (
                          <button type="button" className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors ${sel ? 'bg-cyan-500/15' : 'hover:bg-cyan-500/10'}`}>
                            <span className="w-8 h-8 rounded-full border border-cyan-500/30 bg-[#05101c] flex items-center justify-center font-display font-bold text-[11px] text-amber-300 shrink-0">
                              {getInitials(o.name)}
                            </span>
                            <span className="flex-1 text-left font-mono">
                              <span className="block text-sm text-white">{o.name} <span className="text-cyan-300/70">({o.tag})</span></span>
                              <span className="block text-[11px] text-cyan-400/60">{o.role}</span>
                            </span>
                            {sel && <Check className="w-4 h-4 text-emerald-400" />}
                          </button>
                        )}
                      />
                      <p className="text-[11px] text-cyan-300/60 mt-2 font-mono">Select which user owns and has access to this server.</p>
                    </>
                  )}
                </div>
              )}

              {/* STEP 4: SOFTWARE */}
              {currentStep === 3 && (
                <div className="step-content space-y-6">
                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <span className="font-mono text-xs text-[#4c4c4c]">04A</span>
                      <h2 className="font-display font-bold tracking-wide text-sm text-white">MINECRAFT ENGINES</h2>
                      <span className="flex-1 h-px bg-[#232323]"></span>
                    </div>
                    
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {MINECRAFT_SOFTWARE.map(s => {
                        const Icon = s.icon;
                        return (
                          <button 
                            key={s.id} 
                            type="button" 
                            onClick={() => updateState('software', s.id)}
                            className={`sel-card soft-card p-4 flex flex-col items-center text-center ${state.software === s.id ? 'selected' : ''}`}
                          >
                            <span className="tick"><Check className="w-3 h-3 stroke-[3]" /></span>
                            <Icon className="ic w-6 h-6 mb-2.5" />
                            <span className="font-display font-semibold text-sm text-white">{s.name}</span>
                            <span className="text-[10px] text-[#4c4c4c] mt-1 leading-tight">{s.desc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-3 mb-4">
                      <span className="font-mono text-xs text-[#4c4c4c]">04B</span>
                      <h2 className="font-display font-bold tracking-wide text-sm text-white">APPLICATION & SCRIPT RUNTIMES</h2>
                      <span className="text-[10px] font-mono uppercase bg-white/10 px-2 py-0.5 rounded text-white tracking-widest">Non-Minecraft</span>
                      <span className="flex-1 h-px bg-[#232323]"></span>
                    </div>
                    
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {APPLICATION_SOFTWARE.map(s => {
                        const Icon = s.icon;
                        return (
                          <button 
                            key={s.id} 
                            type="button" 
                            onClick={() => updateState('software', s.id)}
                            className={`sel-card soft-card p-4 flex items-center gap-4 text-left ${state.software === s.id ? 'selected' : ''}`}
                          >
                            <span className="tick"><Check className="w-3 h-3 stroke-[3]" /></span>
                            <div className="w-10 h-10 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                              <Icon className="ic w-5 h-5 text-white" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-display font-semibold text-sm text-white">{s.name}</span>
                                <span className="text-[9px] font-mono bg-white/10 text-white/80 px-1.5 py-0.5 rounded">Standalone</span>
                              </div>
                              <span className="text-[11px] text-[#8f8f8f] block mt-0.5 leading-snug">{s.desc}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {['nodejs', 'python'].includes(state.software) && (
                      <div className="mt-3 p-3 bg-white/[0.03] border border-white/10 rounded-lg flex items-start gap-2.5">
                        <Info className="w-4 h-4 text-[#8f8f8f] shrink-0 mt-0.5" />
                        <p className="text-xs text-[#8f8f8f] font-mono leading-relaxed">
                          Standalone runtime selected: Minecraft game features will be disabled. You will be able to upload your code files (such as <span className="text-white">index.js</span> or <span className="text-white">main.py</span>) via File Manager and start them in the Console.
                        </p>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="flex items-center gap-2 text-sm text-[#8f8f8f] mb-2.5">
                      <GitBranch className="w-4 h-4" /> {['nodejs', 'python'].includes(state.software) ? 'Runtime Version' : 'Software Version'}
                    </label>

                    <CategorizedVersionDropdown
                      value={state.version}
                      onChange={(v: string) => updateState('version', v)}
                      versions={versions}
                      software={state.software}
                      placeholder="Select a version..."
                    />
                    {!['nodejs', 'python'].includes(state.software) && (
                      <div className="mt-2.5 flex items-center gap-1.5 text-xs text-emerald-400 font-mono bg-emerald-500/5 px-2.5 py-1.5 rounded-lg border border-emerald-500/10">
                        <Sparkles className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
                        <span>Java Auto-detect: <strong>Java {getJavaVersionForMinecraft(state.version, state.software)}</strong> will be automatically provisioned</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 5: REVIEW */}
              {currentStep === 4 && (
                <div className="step-content">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="font-mono text-xs text-[#4c4c4c]">05</span>
                    <h2 className="font-display font-bold tracking-wide text-sm">FINAL SPECIFICATION</h2>
                    <span className="flex-1 h-px bg-[#232323]"></span>
                  </div>
                  
                  {!deployed && deployProgress === 0 && (
                    <>
                      <div className="font-mono text-[13px] divide-y divide-cyan-500/20 border border-cyan-500/25 bg-[#05101c]">
                        {renderReviewRow('INSTANCE', state.name || '—')}
                        {renderReviewRow('RUNTIME', state.runtimeType === 'local' ? 'Local Process (Beta)' : 'Docker')}
                        {renderReviewRow('PLACEMENT', state.schedulingMode === 'auto' ? `Auto-Schedule (${state.location === 'any' ? 'Any Region' : state.location})` : 'Manual Selection')}
                        {renderReviewRow('TARGET NODE', state.schedulingMode === 'auto'
                          ? (schedulePreview?.node ? `${schedulePreview.node.name} (${schedulePreview.node.location})` : 'Auto-Assigned on Deploy')
                          : (nodes.find((n: any) => n.id === state.node)?.name || state.node || '—'))}
                        {renderReviewRow('PORT', state.schedulingMode === 'auto'
                          ? String(schedulePreview?.allocation?.port || state.port)
                          : String(state.port))}
                        {renderReviewRow('DESCRIPTION', state.desc || '—')}
                        {renderReviewRow('RAM', state.ram + ' GB')}
                        {renderReviewRow('CPU ' + (state.auto ? '(AUTO)' : '(MANUAL)'), state.cpu + ' %')}
                        {renderReviewRow('DISK', state.disk + ' GB')}
                        {renderReviewRow('IP ALIAS', state.ip || '—')}
                        {(user?.role === "admin" || user?.role === "owner") && renderReviewRow('OWNER ID', state.owner || '—')}
                        {renderReviewRow('SOFTWARE', SOFTWARE.find(s => s.id === state.software)?.name || 'Unknown')}
                        {renderReviewRow('VERSION', state.version || 'latest')}
                        {!['nodejs', 'python'].includes(state.software) && renderReviewRow('JAVA RUNTIME', `Java ${getJavaVersionForMinecraft(state.version, state.software)} (Auto-detected)`)}
                        
                        <div className="px-4 py-4">
                          <div className="flex justify-between text-[10px] text-cyan-300/70 tracking-widest mb-2 font-mono">
                            <span>EST. HOST FOOTPRINT</span>
                            <span>{Math.min(100, Math.round(state.ram / 32 * 100))}%</span>
                          </div>
                          <div className="w-full bg-cyan-950/60 h-1.5 overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-blue-500 via-cyan-400 to-amber-300 transition-all duration-500" style={{ width: `${Math.min(100, Math.round(state.ram / 32 * 100))}%` }}></div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {deployProgress > 0 && !deployed && (
                    <div className="mt-6 border border-cyan-500/30 bg-[#05101c] p-4">
                      <div className="flex justify-between items-center mb-2.5">
                        <span className="text-sm font-mono text-cyan-300">Provisioning container...</span>
                        <span className="text-sm font-mono text-amber-300">{Math.round(deployProgress)}%</span>
                      </div>
                      <div className="w-full bg-cyan-950/60 h-1.5 overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-blue-500 via-emerald-400 to-amber-300 transition-all duration-300" style={{ width: `${deployProgress}%` }}></div>
                      </div>
                    </div>
                  )}

                  {deployed && (
                    <div className="mt-6 border border-emerald-400/50 bg-emerald-500/10 p-6 text-center">
                      <div className="w-12 h-12 mx-auto mb-3 bg-gradient-to-br from-emerald-400 to-cyan-400 text-[#040b14] flex items-center justify-center">
                        <Check className="w-6 h-6 stroke-[3]" />
                      </div>
                      <p className="font-display font-bold text-lg text-white">Instance Deployed</p>
                      <p className="text-cyan-200 text-sm mt-1 font-mono">
                        {state.name} → {state.ram}GB
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {(stepError || deployError) && (
              <div className="mt-6 p-3.5 border border-red-400/40 bg-red-500/10 text-red-200 text-xs font-mono flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{deployError || stepError}</span>
              </div>
            )}

            {/* NAV */}
            <div className="flex items-center justify-between gap-3 mt-9 pt-7 border-t border-cyan-500/20">
              <button 
                type="button" 
                onClick={() => { if (currentStep > 0) showStep(currentStep - 1); }}
                disabled={currentStep === 0 || deployed || deployProgress > 0}
                className="btn-ghost px-5 py-3 text-sm font-medium flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" /> BACK
              </button>
              
              <span className="font-mono text-[11px] tracking-widest text-[#4c4c4c] hidden sm:block">
                STEP {currentStep + 1} / {STEPS.length}
              </span>
              
              <button 
                type="button" 
                onClick={handleNext}
                disabled={deployed || deployProgress > 0 || isCheckingPort}
                className="btn-white px-7 py-3 text-sm font-display font-bold tracking-widest flex items-center gap-2"
              >
                <span>{isCheckingPort ? 'CHECKING...' : currentStep === STEPS.length - 1 ? (deployed ? 'DEPLOYED' : 'LAUNCH') : 'NEXT'}</span>
                {isCheckingPort ? null : currentStep === STEPS.length - 1 ? <Rocket className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4 rotate-180" />}
              </button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
