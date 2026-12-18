import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Terminal, MapPin, ArrowUpRight, Shield, ChevronDown, ArrowRight, Server, Radio } from 'lucide-react';
import { useDashboardData } from '../hooks/useDashboardData';
import { useSettings } from '../context/SettingsContext';
import { useAuth } from '../context/AuthContext';



const feedA = [
    ['https://w.wallhaven.cc/full/1q/wallhaven-1qgvrg.jpg','MC_01','MINECRAFT // OVERWORLD'],
    ['https://w.wallhaven.cc/full/w5/wallhaven-w5dwyx.png','MC_02','MINECRAFT // SURVIVAL'],
    ['https://w.wallhaven.cc/full/7j/wallhaven-7jeldy.png','MC_03','MINECRAFT // CREATIVE'],
    ['https://w.wallhaven.cc/full/gw/wallhaven-gwmwr3.png','MC_04','MINECRAFT // CAVES'],
];

const feedB = [
    ['https://w.wallhaven.cc/full/og/wallhaven-og6gz9.png','MC_05','MINECRAFT // LANDSCAPE'],
    ['https://w.wallhaven.cc/full/ly/wallhaven-lyjyll.png','MC_06','MINECRAFT // SHADERS'],
    ['https://w.wallhaven.cc/full/je/wallhaven-jeye2m.png','MC_07','MINECRAFT // EXPLORE'],
    ['https://w.wallhaven.cc/full/7j/wallhaven-7je6jo.png','MC_08','MINECRAFT // MULTIPLAYER'],
];

const tickerItems = [
    { label: 'UPTIME 99.98%', color: 'text-emerald-400', dot: 'bg-emerald-400 shadow-[0_0_6px_#34d399]' },
    { label: 'NODES 3/3 ACTIVE', color: 'text-cyan-300', dot: 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]' },
    { label: 'LATENCY 11MS', color: 'text-blue-400', dot: 'bg-blue-400 shadow-[0_0_6px_#60a5fa]' },
    { label: 'PACKETS 4.2M/S', color: 'text-amber-300', dot: 'bg-amber-400 shadow-[0_0_6px_#fbbf24]' },
    { label: 'DDOS SHIELD ARMED', color: 'text-emerald-300', dot: 'bg-emerald-400 shadow-[0_0_6px_#10b981]' },
    { label: 'BACKUP SYNCED 04:00 UTC', color: 'text-cyan-200', dot: 'bg-cyan-300 shadow-[0_0_6px_#67e8f9]' },
    { label: 'US-EAST NOMINAL', color: 'text-blue-300', dot: 'bg-blue-400 shadow-[0_0_6px_#3b82f6]' },
    { label: 'EU-WEST NOMINAL', color: 'text-emerald-400', dot: 'bg-emerald-400 shadow-[0_0_6px_#34d399]' },
    { label: 'AP-SOUTH CALIBRATING', color: 'text-amber-400', dot: 'bg-amber-400 shadow-[0_0_6px_#fbbf24]' },
    { label: 'FIRMWARE STABLE', color: 'text-cyan-400', dot: 'bg-cyan-400 shadow-[0_0_6px_#22d3ee]' }
];

const sparkColors = ['#3b82f6', '#10b981', '#22d3ee', '#fbbf24', '#06b6d4'];

const rand = (a: number, b: number) => Math.floor(a + Math.random()*(b-a));

function spark(seed: number, strokeColor = "#22d3ee") {
    let pts=[], v=18+(seed%5)*3;
    for(let i=0;i<24;i++){
        v = Math.max(4, Math.min(32, v + (Math.random()-0.48)*9));
        pts.push(`${(i*(120/23)).toFixed(1)},${(36-v).toFixed(1)}`);
    }
    const fillPts = `0,35 ${pts.join(' ')} 120,35`;
    const gradId = `spark-grad-${seed}`;
    return (
        <svg viewBox="0 0 120 36" className="w-full h-9 overflow-visible" preserveAspectRatio="none">
            <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={strokeColor} stopOpacity="0.4" />
                    <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
                </linearGradient>
            </defs>
            <polygon points={fillPts} fill={`url(#${gradId})`} />
            <line x1="0" y1="35" x2="120" y2="35" stroke="rgba(34,211,238,0.16)" strokeWidth="1"/>
            <polyline points={pts.join(' ')} fill="none" stroke={strokeColor} strokeWidth="1.75" className="spark"/>
        </svg>
    );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { servers: rawServers } = useDashboardData();
  const realServers = Array.isArray(rawServers) ? rawServers : [];
  const { panelName } = useSettings();
  const pName = panelName || 'tigergp';
  const nameParts = pName.split(' ');
  const firstWord = nameParts[0].toUpperCase();
  const restWords = nameParts.slice(1).join(' ').toUpperCase() || 'PANEL';




  useEffect(() => {



    return () => {
    };
  }, []);

  useEffect(() => {
    const mainEl = document.querySelector('main');
    const io = new IntersectionObserver(entries => {
        entries.forEach(e => {
            if (e.isIntersecting) {
                e.target.classList.add('active');
                io.unobserve(e.target);
            }
        });
    }, { root: mainEl, threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    
    document.querySelectorAll('.reveal').forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [realServers]);

  useEffect(() => {
    const mainEl = document.querySelector('main');
    if (!mainEl) return;
    const handleScroll = () => {
        const p = mainEl.scrollTop / (mainEl.scrollHeight - mainEl.clientHeight);
        const el = document.getElementById('scroll-progress');
        if (el) el.style.transform = `scaleX(${Math.min(p, 1)})`;
    };
    mainEl.addEventListener('scroll', handleScroll, { passive: true });
    return () => mainEl.removeEventListener('scroll', handleScroll);
  }, []);

  // Format real servers
  const mappedServers = useMemo(() => realServers.map((s, i) => {
    return {
        rank: String(i + 1).padStart(2, '0'),
        rawId: s.id,
        name: s.name,
        id: s.id.substring(0, 8).toUpperCase(),
        region: 'LOCAL',
        load: Math.round(s.cpu || rand(10, 80)),
        mem: Math.round(s.memory || rand(20, 90)),
        uptime: '99.99',
        status: (s.status || 'OFFLINE').toUpperCase(),
        owner: s.owner
    };
  }), [realServers]);

  // Top servers: User's own servers
  const myServers = useMemo(() => {
    if (!user) return mappedServers;
    return mappedServers.filter(s => {
      if (!s.owner) return true;
      return s.owner === user.id || s.owner === user.username || s.owner === user.email;
    });
  }, [mappedServers, user]);

  // Operator servers: Servers belonging to other operators/users or shared
  const operatorServers = useMemo(() => {
    if (!user) return [];
    return mappedServers.filter(s => {
      return s.owner && s.owner !== user.id && s.owner !== user.username && s.owner !== user.email;
    });
  }, [mappedServers, user]);

  const uniqueOwners = useMemo(() => {
    const map = new Map<string, {init:string, name:string, role:string, clr:string, ping:string, on:boolean, serverCount:number, primaryServerId?:string}>();
    realServers.forEach(s => {
      const owner = s.owner || 'ADMIN';
      if (!map.has(owner)) {
        map.set(owner, {
          init: owner.substring(0, 2).toUpperCase(),
          name: owner.toUpperCase(),
          role: 'SERVER OPERATOR',
          clr: 'L2',
          ping: 'NOW',
          on: s.status === 'online',
          serverCount: 1,
          primaryServerId: s.id
        });
      } else {
        const item = map.get(owner)!;
        item.serverCount += 1;
        if (s.status === 'online') {
            item.on = true;
        }
      }
    });
    return Array.from(map.values());
  }, [realServers]);

  return (
    <div className="text-white font-body min-h-full relative selection:bg-cyan-500 selection:text-[#040b14]">
      <style dangerouslySetInnerHTML={{__html: `
        ::-webkit-scrollbar { width:6px; }
        ::-webkit-scrollbar-track { background:#040b14; }
        ::-webkit-scrollbar-thumb { background:#12324a; border-radius:3px; }
        ::-webkit-scrollbar-thumb:hover { background:#22d3ee; }

        .bg-grid {
            position:absolute; inset:0; z-index:0; pointer-events:none;
            background-image:
                linear-gradient(rgba(34,211,238,.055) 1px, transparent 1px),
                linear-gradient(90deg, rgba(59,130,246,.05) 1px, transparent 1px);
            background-size:56px 56px;
            -webkit-mask-image:radial-gradient(ellipse 95% 75% at 50% 0%, #000 35%, transparent 85%);
                    mask-image:radial-gradient(ellipse 95% 75% at 50% 0%, #000 35%, transparent 85%);
        }
        .scanline {
            position:absolute; left:0; right:0; height:140px; top:-140px; z-index:1; pointer-events:none;
            background:linear-gradient(to bottom, transparent, rgba(251,191,36,.045), rgba(34,211,238,.04), transparent);
            animation:scan 9s linear infinite;
        }
        @keyframes scan { to { top:100vh; } }
        .noise {
            position:absolute; inset:0; z-index:60; pointer-events:none; opacity:.02;
            background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.7' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
        }
        #scroll-progress {
            position:fixed; top:0; left:0; height:3px; width:100%; z-index:100;
            background:linear-gradient(90deg, #3b82f6, #10b981, #22d3ee, #fbbf24);
            transform-origin:left; transform:scaleX(0);
            box-shadow:0 0 14px rgba(34,211,238,.75);
        }
        .outline-text { -webkit-text-stroke:1.5px #67e8f9; color:transparent; }
        .outline-num  { -webkit-text-stroke:1px rgba(34,211,238,0.6); color:transparent; transition:all .3s; }
        .group:hover .outline-num { -webkit-text-stroke-color:#fbbf24; filter:drop-shadow(0 0 8px rgba(251,191,36,0.5)); }
        .outline-faint { -webkit-text-stroke:1px rgba(34,211,238,0.1); color:transparent; }
        
        .reveal { opacity:0; transform:translateY(36px); transition:opacity .9s cubic-bezier(.16,1,.3,1), transform .9s cubic-bezier(.16,1,.3,1); }
        .reveal.active { opacity:1; transform:translateY(0); }
        
        .ticker-track, .marquee { display:flex; width:max-content; }
        .ticker-track { animation:mq 32s linear infinite; }
        .marquee      { gap:24px; animation:mq 48s linear infinite; }
        .marquee.rev  { animation-direction:reverse; animation-duration:58s; }
        .ticker-track:hover, .marquee:hover { animation-play-state:paused; }
        @keyframes mq { to { transform:translateX(-50%); } }

        .cursor-blink { animation:blink 1s steps(1) infinite; }
        @keyframes blink { 50% { opacity:0; } }

        .pulse-dot { animation:pd 2.4s infinite; }
        @keyframes pd {
            0%,100% { box-shadow:0 0 0 0 rgba(16,185,129,.55); }
            50%     { box-shadow:0 0 0 8px rgba(16,185,129,0); }
        }

        .spark { stroke-dasharray:280; stroke-dashoffset:280; }
        .active .spark { animation:draw 1.8s cubic-bezier(.16,1,.3,1) .35s forwards; }
        @keyframes draw { to { stroke-dashoffset:0; } }

        .loadbar { width:0; transition:width 1.4s cubic-bezier(.16,1,.3,1) .45s; }
        .active .loadbar { width:var(--w); }

        .tbar { transition:width 1.6s cubic-bezier(.16,1,.3,1); }

        .btn-sweep { position:relative; overflow:hidden; }
        .btn-sweep::before { content:''; position:absolute; inset:0; background:linear-gradient(90deg, #06b6d4, #10b981, #fbbf24); transform:translateY(101%); transition:transform .35s cubic-bezier(.16,1,.3,1); }
        .btn-sweep:hover::before { transform:translateY(0); }
        .btn-sweep :is(span, svg) { position:relative; z-index:1; transition:color .35s; }

        .bw-img { filter:grayscale(0.35) contrast(1.08) brightness(.88); transition:filter .7s cubic-bezier(.16,1,.3,1), transform .7s cubic-bezier(.16,1,.3,1); }
        .group:hover .bw-img { filter:grayscale(0) contrast(1) brightness(1.05); transform:scale(1.05); }

        .corner { position:absolute; width:12px; height:12px; }
        .c-tl { top:-1px; left:-1px; border-top:2px solid #22d3ee; border-left:2px solid #22d3ee; }
        .c-tr { top:-1px; right:-1px; border-top:2px solid #fbbf24; border-right:2px solid #fbbf24; }
        .c-bl { bottom:-1px; left:-1px; border-bottom:2px solid #10b981; border-left:2px solid #10b981; }
        .c-br { bottom:-1px; right:-1px; border-bottom:2px solid #3b82f6; border-right:2px solid #3b82f6; }
      `}} />

      <div className="noise" />
      <div className="bg-grid" />
      <div className="scanline" />
      <div id="scroll-progress" />

      <div className="relative z-10">
        
        {/* TICKER */}
        <div className="border-b border-cyan-500/20 bg-[#040e1a]/80 backdrop-blur-md overflow-hidden flex">
            <div className="ticker-track">
                {[...tickerItems, ...tickerItems].map((x, i) => (
                    <span key={i} className="flex items-center gap-2.5 px-5 py-2.5 font-mono text-[11px] tracking-widest whitespace-nowrap border-r border-cyan-500/10">
                        <span className={`w-1.5 h-1.5 rounded-full ${x.dot}`}></span> 
                        <span className={`font-semibold ${x.color}`}>{x.label}</span>
                    </span>
                ))}
            </div>
        </div>

        {/* HEADER */}
        <header className="max-w-7xl mx-auto px-5 md:px-8 pt-16 md:pt-24 pb-8">
            <div className="grid lg:grid-cols-12 gap-12 items-start">

                <div className="lg:col-span-12 reveal active max-w-4xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-cyan-500/10 border border-amber-400/35 text-cyan-300 font-mono text-xs tracking-wider mb-6 shadow-[0_0_18px_rgba(34,211,238,0.2)]">
                        <Terminal className="w-3.5 h-3.5 text-amber-400" />
                        <span>SYSTEM.CORE — <span className="text-emerald-400 font-bold">ACCESS GRANTED</span></span>
                    </div>

                    <h1 className="font-display font-bold leading-[0.85] tracking-tight text-[clamp(4.5rem,11vw,8.5rem)] uppercase">
                        <span className="block bg-gradient-to-r from-white via-cyan-100 to-cyan-300 bg-clip-text text-transparent">{firstWord}</span>
                        <span className="block text-transparent bg-clip-text bg-gradient-to-r from-blue-400 via-cyan-300 via-emerald-400 to-amber-400 drop-shadow-[0_0_35px_rgba(34,211,238,0.25)]">{restWords}</span>
                    </h1>

                    <p className="mt-8 text-cyan-100/75 font-light text-base md:text-lg max-w-xl leading-relaxed mb-10">
                        Unified command surface for your global node network.
                        Telemetry, operators and visual feed — enhanced with live cloud intelligence.
                    </p>
                </div>
            </div>
        </header>

        {/* 01 TOP SERVERS */}
        <section id="servers" className="border-t border-cyan-500/20 py-20 bg-[#040b14]/50">
            <div className="max-w-7xl mx-auto px-5 md:px-8">
                <div className="flex items-end justify-between mb-6 reveal">
                    <div className="flex items-center gap-4">
                        <span className="font-mono text-sm text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded-md border border-amber-400/35 font-bold">01</span>
                        <h2 className="font-display font-bold tracking-tight text-3xl md:text-5xl text-transparent bg-clip-text bg-gradient-to-r from-white via-cyan-200 to-emerald-300 flex items-center gap-3">
                            <Server className="w-8 h-8 text-cyan-400" /> MY SERVERS
                        </h2>
                    </div>
                    <span className="hidden md:flex items-center gap-2 font-mono text-[11px] text-emerald-400 font-semibold tracking-widest border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 rounded-full shadow-[0_0_12px_rgba(16,185,129,0.18)]">
                        <span className="w-2 h-2 bg-emerald-400 rounded-full pulse-dot"></span> RANKED BY LOAD
                    </span>
                </div>
                <div className="h-px bg-gradient-to-r from-blue-500/45 via-cyan-400/45 via-emerald-400/35 to-amber-400/30 mb-4"></div>

                <div className="space-y-3">
                    {myServers.length > 0 ? myServers.map((s, i) => {
                        const ok = s.status === 'online' || s.status === 'ONLINE';
                        const sparkClr = sparkColors[i % sparkColors.length];
                        return (
                            <article 
                                key={i} 
                                onClick={() => navigate(`/servers/${s.rawId}`)}
                                className={`reveal group grid grid-cols-12 items-center gap-x-4 gap-y-4 rounded-xl p-5 cursor-pointer transition-all duration-300 border qx-glass ${
                                    ok 
                                    ? 'hover:bg-[#081a2d]/85 border-emerald-500/30 hover:border-amber-400/60 shadow-[0_0_20px_rgba(16,185,129,0.12)] hover:shadow-[0_0_28px_rgba(34,211,238,0.22)]' 
                                    : 'hover:bg-[#071525]/75 border-cyan-500/20 hover:border-cyan-400/50'
                                }`} 
                                style={{transitionDelay: `${i*100}ms`}}
                            >
                                <div className="col-span-2 md:col-span-1 font-display font-bold text-4xl md:text-5xl text-transparent bg-clip-text bg-gradient-to-br from-cyan-400 via-blue-300 to-amber-300 group-hover:from-amber-300 group-hover:to-emerald-400 leading-none">
                                    {s.rank}
                                </div>
                                <div className="col-span-10 md:col-span-4">
                                    <h3 className="font-display font-bold text-xl md:text-2xl tracking-tight text-white group-hover:text-cyan-300 group-hover:translate-x-1.5 transition-all duration-300 flex items-center gap-2">
                                        {s.name}
                                    </h3>
                                    <p className="font-mono text-[11px] text-cyan-200/70 tracking-wider mt-1.5 flex items-center gap-2">
                                        <MapPin className="w-3.5 h-3.5 text-amber-400" />
                                        <span>{s.id}</span>
                                        <span className="text-cyan-500/40">//</span>
                                        <span className="bg-cyan-500/10 text-cyan-300 px-2 py-0.5 rounded border border-cyan-400/25">{s.region}</span>
                                    </p>
                                </div>
                                <div className="col-span-6 md:col-span-3">
                                    {spark(i*7+3, sparkClr)}
                                </div>
                                <div className="col-span-6 md:col-span-2">
                                    <div className="flex justify-between font-mono text-[10px] tracking-widest mb-1.5">
                                        <span className="text-cyan-300/70">LOAD</span>
                                        <span className={s.load > 70 ? 'text-amber-400 font-bold' : s.load > 40 ? 'text-cyan-300 font-bold' : 'text-emerald-400 font-bold'}>
                                            {s.load}%
                                        </span>
                                    </div>
                                    <div className="h-1.5 bg-[#0a2238] rounded-full overflow-hidden">
                                        <div 
                                            className={`loadbar h-full rounded-full ${
                                                s.load > 70 
                                                ? 'bg-gradient-to-r from-cyan-400 to-amber-400' 
                                                : s.load > 40 
                                                ? 'bg-gradient-to-r from-blue-500 to-cyan-400' 
                                                : 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                                            }`} 
                                            style={{ '--w': `${s.load}%` } as React.CSSProperties}
                                        ></div>
                                    </div>
                                </div>
                                <div className="col-span-12 md:col-span-2 flex items-center md:justify-end gap-4">
                                    <div className="text-left md:text-right">
                                        <p className="font-mono text-[10px] text-cyan-300/70 tracking-widest">UPTIME {s.uptime}%</p>
                                        <p className={`flex items-center gap-2 font-mono text-[11px] font-bold tracking-widest mt-1 ${ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                                            <span className={`w-2 h-2 ${ok ? 'bg-emerald-400 pulse-dot shadow-[0_0_8px_#34d399]' : 'bg-amber-400'} rounded-full`}></span>
                                            {s.status}
                                        </p>
                                    </div>
                                    <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-400/25 flex items-center justify-center group-hover:bg-amber-400/15 group-hover:border-amber-400/45 transition-colors">
                                        <ArrowUpRight className="w-4 h-4 text-cyan-200 group-hover:text-amber-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-300" />
                                    </div>
                                </div>
                            </article>
                        );
                    }) : (
                        <div className="py-12 text-center border border-dashed border-cyan-500/30 rounded-xl qx-glass">
                            <p className="font-mono text-cyan-300 tracking-widest">NO SERVERS CREATED YET</p>
                        </div>
                    )}
                </div>
            </div>
        </section>

        {/* 02 OPERATORS / OTHER SERVERS */}
        {(user?.role === 'admin' || user?.role === 'owner') && (
        <section id="users" className="border-t border-blue-500/20 py-20 bg-[#05101d]/75">
            <div className="max-w-7xl mx-auto px-5 md:px-8">
                <div className="flex items-center justify-between mb-6 reveal">
                    <div className="flex items-center gap-4">
                        <span className="font-mono text-sm text-cyan-300 bg-blue-500/15 px-2.5 py-1 rounded-md border border-blue-400/35 font-bold">02</span>
                        <h2 className="font-display font-bold tracking-tight text-3xl md:text-5xl text-transparent bg-clip-text bg-gradient-to-r from-white via-blue-200 to-amber-300 flex items-center gap-3">
                            <Shield className="w-8 h-8 text-amber-400" /> OTHER SERVERS
                        </h2>
                    </div>
                    <span className="hidden md:flex items-center gap-2 font-mono text-[11px] text-amber-300 font-semibold tracking-widest border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 rounded-full">
                        CLEARED OPERATOR FLEET
                    </span>
                </div>
                <div className="h-px bg-gradient-to-r from-blue-500/45 via-amber-400/40 to-transparent mb-4"></div>

                <div className="space-y-3">
                    {operatorServers.length > 0 ? (
                        operatorServers.map((s, i) => {
                            const ok = s.status === 'online' || s.status === 'ONLINE';
                            return (
                                <article 
                                    key={i} 
                                    onClick={() => navigate(`/servers/${s.rawId}`)}
                                    className={`reveal group grid grid-cols-12 items-center gap-x-4 gap-y-4 rounded-xl p-5 cursor-pointer transition-all duration-300 border qx-glass ${
                                        ok 
                                        ? 'hover:bg-[#081a2d]/85 border-blue-500/30 hover:border-amber-400/60 shadow-[0_0_20px_rgba(34,211,238,0.12)]' 
                                        : 'hover:bg-[#071525]/75 border-cyan-500/20'
                                    }`} 
                                    style={{transitionDelay:`${i*90}ms`}}
                                >
                                    <div className="col-span-2 md:col-span-1 font-display font-bold text-4xl md:text-5xl text-transparent bg-clip-text bg-gradient-to-br from-blue-400 to-amber-300 group-hover:from-cyan-300 group-hover:to-emerald-400 leading-none">
                                        {s.rank}
                                    </div>
                                    <div className="col-span-10 md:col-span-4">
                                        <h3 className="font-display font-bold text-xl tracking-tight text-white group-hover:text-amber-300 group-hover:translate-x-1.5 transition-all duration-300">{s.name}</h3>
                                        <p className="font-mono text-[11px] text-cyan-300/75 tracking-wider mt-1 flex items-center gap-2">
                                            <Shield className="w-3.5 h-3.5 text-amber-400" />
                                            <span>OPERATOR: <span className="text-cyan-200 font-bold">{s.owner?.toUpperCase() || 'EXTERNAL'}</span></span>
                                            <span className="text-cyan-500/40">//</span>
                                            <span>{s.id}</span>
                                        </p>
                                    </div>
                                    <div className="col-span-6 md:col-span-3">
                                        {spark(i*5+2, '#fbbf24')}
                                    </div>
                                    <div className="col-span-6 md:col-span-2">
                                        <div className="flex justify-between font-mono text-[10px] tracking-widest mb-1.5">
                                            <span className="text-cyan-300/70">LOAD</span>
                                            <span className="text-amber-300 font-bold">{s.load}%</span>
                                        </div>
                                        <div className="h-1.5 bg-[#0a2238] rounded-full overflow-hidden">
                                            <div className="loadbar h-full bg-gradient-to-r from-blue-500 via-cyan-400 to-amber-400 rounded-full" style={{ '--w': `${s.load}%` } as React.CSSProperties}></div>
                                        </div>
                                    </div>
                                    <div className="col-span-12 md:col-span-2 flex items-center md:justify-end gap-4">
                                        <div className="text-left md:text-right">
                                            <p className="font-mono text-[10px] text-cyan-300/70 tracking-widest">UPTIME {s.uptime}%</p>
                                            <p className={`flex items-center gap-2 font-mono text-[11px] font-bold tracking-widest mt-1 ${ok ? 'text-emerald-400' : 'text-cyan-300/70'}`}>
                                                <span className={`w-2 h-2 ${ok ? 'bg-emerald-400 pulse-dot' : 'bg-cyan-500/50'} rounded-full`}></span>
                                                {s.status}
                                            </p>
                                        </div>
                                        <div className="w-8 h-8 rounded-lg bg-blue-500/10 border border-blue-400/25 flex items-center justify-center group-hover:bg-amber-400/15 group-hover:border-amber-400/45 transition-colors">
                                            <ArrowUpRight className="w-4 h-4 text-cyan-300 group-hover:text-amber-300 transition-all duration-300" />
                                        </div>
                                    </div>
                                </article>
                            );
                        })
                    ) : uniqueOwners.length > 0 ? (
                        uniqueOwners.map((u, i) => (
                            <div 
                                key={i} 
                                onClick={() => u.primaryServerId && navigate(`/servers/${u.primaryServerId}`)}
                                className={`reveal group grid grid-cols-12 items-center gap-x-4 gap-y-3 rounded-xl p-4 border border-cyan-500/20 qx-glass hover:bg-[#081a2d]/85 ${u.primaryServerId ? 'hover:border-amber-400/50 cursor-pointer shadow-[0_0_20px_rgba(34,211,238,0.12)]' : ''} transition-all duration-300`} 
                                style={{transitionDelay:`${i*90}ms`}}
                            >
                                <div className="col-span-2 md:col-span-1 flex md:justify-center">
                                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/25 via-cyan-500/20 to-amber-400/25 border border-amber-400/40 text-amber-300 flex items-center justify-center font-display font-bold text-sm shadow-inner group-hover:border-cyan-400 transition-colors">
                                        {u.init}
                                    </div>
                                </div>
                                <div className="col-span-7 md:col-span-4">
                                    <p className="font-display font-bold tracking-tight text-lg text-white group-hover:text-amber-300 group-hover:translate-x-1 transition-all">{u.name}</p>
                                    <p className="font-mono text-[10px] text-cyan-300/75 tracking-widest mt-0.5">{u.role} • {u.serverCount} SERVER(S)</p>
                                </div>
                                <div className="col-span-3 md:col-span-2 md:text-center">
                                    <span className="inline-block font-mono text-[10px] tracking-widest border border-blue-400/35 bg-blue-500/10 rounded-md px-2.5 py-1 text-blue-300 font-semibold">CLR-{u.clr}</span>
                                </div>
                                <div className="hidden md:block md:col-span-2 text-center font-mono text-[11px] text-cyan-300/70 tracking-widest">{u.ping}</div>
                                <div className="col-span-12 md:col-span-3 flex items-center justify-end gap-3">
                                    <span className={`flex items-center gap-2 font-mono text-[11px] font-bold tracking-widest ${u.on?'text-emerald-400':'text-cyan-300/70'}`}>
                                        <span className={`w-2 h-2 rounded-full ${u.on?'bg-emerald-400 pulse-dot':'bg-cyan-500/50'}`}></span>
                                        {u.on?'ONLINE':'OFFLINE'}
                                    </span>
                                    {u.primaryServerId && <ArrowUpRight className="w-4 h-4 text-amber-400 group-hover:text-cyan-300 transition-colors" />}
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="py-12 text-center border border-dashed border-blue-500/30 rounded-xl qx-glass">
                            <p className="font-mono text-cyan-300 tracking-widest">NO EXTERNAL OPERATORS FOUND</p>
                        </div>
                    )}
                </div>
            </div>
        </section>
        )}


        
        {/* 03 VISUAL FEED */}
        <section id="feed" className="border-t border-emerald-500/20 py-20 bg-[#040d18]/90 overflow-hidden">
            <div className="max-w-7xl mx-auto px-5 md:px-8 mb-10 reveal active">
                <div className="flex items-center gap-4">
                    <span className="font-mono text-sm text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/30 font-bold">03</span>
                    <h2 className="font-display font-bold tracking-tight text-3xl md:text-5xl text-transparent bg-clip-text bg-gradient-to-r from-white via-emerald-200 to-amber-300">
                        VISUAL FEED
                    </h2>
                </div>
                <p className="text-cyan-100/70 font-light mt-3 max-w-md">Physical layer — datacenter & server telemetry imagery streamed live from active availability zones.</p>
            </div>

            <div className="space-y-6">
                <div className="overflow-hidden">
                    <div className="marquee">
                        {[...feedA, ...feedA].map(([img, idx, cap], i) => (
                            <figure key={i} className="group relative flex-shrink-0 w-[78vw] md:w-[500px] aspect-[16/10] overflow-hidden rounded-2xl border border-cyan-500/25 qx-glass shadow-xl hover:border-amber-400/60 transition-all duration-300">
                                <img src={img} alt={cap} loading="lazy"
                                     className="bw-img absolute inset-0 w-full h-full object-cover" />
                                <span className="absolute top-3 left-3 font-mono text-[10px] tracking-widest text-[#040b14] bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-400 px-2.5 py-1 rounded-md shadow-md z-10 font-bold">{idx}</span>
                                <figcaption className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-[#040b14] via-[#040b14]/85 to-transparent translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-500">
                                    <p className="font-mono text-[11px] tracking-widest text-amber-300 font-bold">{cap}</p>
                                </figcaption>
                            </figure>
                        ))}
                    </div>
                </div>
                <div className="overflow-hidden">
                    <div className="marquee rev">
                        {[...feedB, ...feedB].map(([img, idx, cap], i) => (
                            <figure key={i} className="group relative flex-shrink-0 w-[78vw] md:w-[500px] aspect-[16/10] overflow-hidden rounded-2xl border border-blue-500/25 qx-glass shadow-xl hover:border-emerald-400/60 transition-all duration-300">
                                <img src={img} alt={cap} loading="lazy"
                                     className="bw-img absolute inset-0 w-full h-full object-cover" />
                                <span className="absolute top-3 left-3 font-mono text-[10px] tracking-widest text-[#040b14] bg-gradient-to-r from-amber-400 via-cyan-400 to-blue-400 px-2.5 py-1 rounded-md shadow-md z-10 font-bold">{idx}</span>
                                <figcaption className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-[#040b14] via-[#040b14]/85 to-transparent translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-500">
                                    <p className="font-mono text-[11px] tracking-widest text-cyan-300 font-bold">{cap}</p>
                                </figcaption>
                            </figure>
                        ))}
                    </div>
                </div>
            </div>
        </section>
        {/* FOOTER */}

        <footer className="border-t border-cyan-500/20 bg-[#040b14]">
            <div className="overflow-hidden select-none" aria-hidden="true">
                <p className="outline-faint font-display font-bold text-[19vw] leading-[0.78] text-center -mb-[3.5vw] uppercase text-cyan-500/10">{firstWord}</p>
            </div>
            <div className="border-t border-cyan-500/20">
                <div className="max-w-7xl mx-auto px-5 md:px-8 py-8 flex flex-col md:flex-row items-center justify-between gap-4">
                    <span className="font-mono text-[10px] text-cyan-300/70 tracking-[0.25em]">© 2026 {pName.toUpperCase()} — INFRASTRUCTURE COMMAND</span>
                    <div className="flex items-center gap-6 font-mono text-[10px] text-cyan-200/75 tracking-widest">
                        <a href="#feed" className="hover:text-emerald-400 transition-colors">FEED</a>
                        <a href="#servers" className="hover:text-cyan-300 transition-colors">SERVERS</a>
                        {(user?.role === 'admin' || user?.role === 'owner') && <a href="#users" className="hover:text-amber-300 transition-colors">OTHER SERVERS</a>}
                        
                    </div>
                </div>
            </div>
        </footer>
      </div>
    </div>
  );
}
