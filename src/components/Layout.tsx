import React, { useState, useEffect } from "react";
import { Sidebar } from "./Sidebar";
import { Menu, ChevronRight } from "lucide-react";
import { useLocation, matchPath, Link } from "react-router-dom";
import { useSettings } from "../context/SettingsContext";
import GlobalSearchModal from "./GlobalSearchModal";
import NotificationsDropdown from "./NotificationsDropdown";

export default function Layout({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const location = useLocation();
  const { panelName, panelLogo } = useSettings();

  const pName = panelName || 'tigergp';
  const nameParts = pName.split(' ');
  const firstWord = nameParts[0].toUpperCase();
  const restWords = nameParts.slice(1).join(' ').toUpperCase();



  useEffect(() => {
    const handleToggle = () => {
      if (window.innerWidth < 768) {
        setMobileOpen(prev => !prev);
      } else {
        setIsCollapsed(prev => !prev);
      }
    };
    window.addEventListener('toggle-sidebar', handleToggle);
    return () => window.removeEventListener('toggle-sidebar', handleToggle);
  }, []);

  const isServerView = matchPath("/servers/:id/*", location.pathname) && !matchPath("/servers/create", location.pathname);
  const isCreateServer = matchPath("/servers/create", location.pathname);
  const isAdminSettings = matchPath("/admin/settings", location.pathname);

  const getBreadcrumb = () => {
    const path = location.pathname;
    if (path === '/') return 'Overview';
    if (path === '/nodes') return 'Nodes';
    if (path === '/servers') return 'Servers';
    if (path === '/servers/create') return 'Deploy Server';
    if (path.startsWith('/servers/')) return 'Server Management';
    if (path === '/admin/servers') return 'Fleet';
    if (path === '/account') return 'Account';
    if (path === '/api-keys') return 'API Keys';
    return '';
  };

  if (isServerView || isCreateServer || isAdminSettings) {
    return (
      <div className="flex h-[100dvh] w-full bg-transparent text-foreground font-sans overflow-hidden selection:bg-theme-600/30">
        <main className="flex-1 w-full h-full relative z-10 overflow-auto">
          {children}
        </main>
      </div>
    );
  }

  return (
    <div className={`flex h-[100dvh] w-full bg-transparent text-foreground font-sans overflow-hidden selection:bg-theme-600/30`}>
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}
      
      {/* Sidebar Container */}
      <div className={`fixed inset-y-0 left-0 z-50 transform flex-shrink-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} md:relative md:translate-x-0 transition-transform duration-300 ease-in-out`}>
        <Sidebar onClose={() => setMobileOpen(false)} isCollapsed={isCollapsed} toggleCollapse={() => setIsCollapsed(!isCollapsed)} />
      </div>

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative bg-transparent">
        
        {/* NAV */}
        <header className="sticky top-0 z-40 border-b border-cyan-500/20 bg-[#040e1a]/85 backdrop-blur-xl flex-shrink-0">
            <div className="px-4 sm:px-6 h-16 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <button 
                        onClick={() => window.dispatchEvent(new CustomEvent('toggle-sidebar'))}
                        className="md:hidden p-2 -ml-2 text-cyan-300/75 hover:text-amber-300 hover:bg-cyan-500/10 rounded-lg transition-colors cursor-pointer flex items-center justify-center"
                        title="Toggle Sidebar Menu"
                        aria-label="Toggle Sidebar Menu"
                    >
                        <Menu className="w-5 h-5" />
                    </button>
                    {/* Show logo on mobile, breadcrumb on desktop */}
                    <div className="md:hidden">
                      <Link to="/" className="flex items-center gap-2 group">
                          {panelLogo ? (
                              <img src={panelLogo} alt="Logo" className="w-7 h-7 object-contain" />
                          ) : (
                              <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-blue-500 via-cyan-400 to-amber-400 flex items-center justify-center font-display font-bold text-xs text-[#040b14]">
                                  T
                              </div>
                          )}
                          <span className="font-display font-bold text-base tracking-wide uppercase text-white">{firstWord} {restWords && <span className="text-amber-300 font-medium">{restWords}</span>}</span>
                      </Link>
                    </div>

                    <div className="hidden md:flex items-center gap-2 font-mono text-xs text-cyan-300/70">
                      <Link to="/" className="hover:text-amber-300 transition-colors">{firstWord}</Link>
                      <ChevronRight className="w-3.5 h-3.5 text-cyan-500/50" />
                      <span className="text-cyan-100 font-semibold">{getBreadcrumb()}</span>
                    </div>
                </div>
                <div className="flex items-center gap-2 sm:gap-3 ml-auto">
                    {/* SYSTEM NOMINAL status badge */}
                    <div className="hidden sm:flex items-center gap-2 font-mono text-[10px] text-emerald-300 tracking-wider px-3 py-1.5 rounded-full bg-emerald-500/10 border border-amber-400/30 shadow-[0_0_12px_rgba(34,211,238,0.16)]">
                        <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse shadow-[0_0_6px_#34d399]"></span> 
                        <span className="font-semibold text-emerald-300">SYSTEM NOMINAL</span>
                    </div>
                    <GlobalSearchModal />
                    <NotificationsDropdown />
                </div>
            </div>
        </header>

        {/* Main Content */}
        <main className={`flex-1 w-full h-full relative z-0 overflow-x-hidden overflow-y-auto pb-safe custom-scrollbar`}>
          {location.pathname === "/" ? children : (
            <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto w-full">
              {children}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
