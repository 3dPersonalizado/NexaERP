import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Bell, 
  TrendingUp, 
  Clock, 
  CircleDollarSign, 
  Zap,
  Database,
  Wifi,
  Cpu,
  ShieldCheck
} from 'lucide-react';
import { cn } from '../lib/utils';

// Consolidated child components
import Dashboard from './Dashboard';
import NotificationsModule from './NotificationsModule';
import OperationalPerformance from './OperationalPerformance';
import HistoryModule from './HistoryModule';
import CashierHistoryModule from './CashierHistoryModule';
import AutomationModule from './AutomationModule';
import NFCPresenceModule from './NFCPresenceModule';
import CentralAcesso from './CentralAcesso';

export default function CentralOperacional() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('aba') || 'visao-geral';

  // Environment host detection
  const detectedEnv = useMemo(() => {
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('android')) return 'Android APK';
    if (ua.includes('electron') || ua.includes('tauri')) return 'Desktop Native';
    return 'Cloud Web Client';
  }, []);

  const tabs = [
    { id: 'visao-geral', label: 'Visão Geral', icon: LayoutDashboard },
    { id: 'central-acesso', label: 'Central de Acesso', icon: ShieldCheck },
    { id: 'ponto', label: 'Ponto NFC', icon: Clock },
    { id: 'alertas', label: 'Alertas', icon: Bell },
    { id: 'relatorios', label: 'Relatórios', icon: TrendingUp },
    { id: 'auditoria', label: 'Auditoria', icon: Clock },
    { id: 'caixa', label: 'Caixa', icon: CircleDollarSign },
    { id: 'automacoes', label: 'Automações', icon: Zap },
  ];

  const handleTabChange = (tabId: string) => {
    setSearchParams({ aba: tabId });
  };

  // Render the appropriate component based on the active tab
  const renderTabContent = () => {
    switch (activeTab) {
      case 'visao-geral':
        return <Dashboard />;
      case 'central-acesso':
        return <CentralAcesso />;
      case 'ponto':
        return <NFCPresenceModule />;
      case 'alertas':
        return <NotificationsModule />;
      case 'relatorios':
        return <OperationalPerformance />;
      case 'auditoria':
        return <HistoryModule />;
      case 'caixa':
        return <CashierHistoryModule />;
      case 'automacoes':
        return <AutomationModule />;
      default:
        return <Dashboard />;
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#070707] text-zinc-100 select-none overflow-hidden">
      {/* 1. TOPO OPERACIONAL - TOWER OF CONTROL HEADER */}
      <header className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-white/5 bg-[#0e0e0e] px-4 py-3 md:px-6 shrink-0 z-10 w-full">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0 shadow-[0_0_15px_rgba(16,185,129,0.1)]">
            <Cpu className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h1 className="text-sm font-black text-white uppercase tracking-wider leading-none mb-1">Central Operacional</h1>
            <p className="text-[9px] text-[#16c784] uppercase font-black tracking-widest leading-none">TORRE DE CONTROLE WMS/SaaS</p>
          </div>
        </div>

        {/* Diagnostic Connection Badges for Premium Look */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <div className="flex items-center gap-2 bg-[#141414] border border-white/5 px-2.5 py-1 rounded-lg">
            <Database className="w-3 h-3 text-emerald-400" />
            <div className="flex flex-col text-left">
              <span className="text-[6.5px] uppercase font-bold text-white/30 tracking-widest leading-none">DB STATUS</span>
              <span className="text-[8.5px] font-mono font-bold text-emerald-400 leading-none">IDB Conectado</span>
            </div>
          </div>
          <div className="flex items-center gap-2 bg-[#141414] border border-white/5 px-2.5 py-1 rounded-lg">
            <Wifi className="w-3 h-3 text-emerald-400 animate-pulse" />
            <div className="flex flex-col text-left">
              <span className="text-[6.5px] uppercase font-bold text-white/30 tracking-widest leading-none">CONEXÃO</span>
              <span className="text-[8.5px] font-mono font-bold text-white leading-none">Sincronizado</span>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2 bg-gradient-to-r from-[#141414] to-[#121212] border border-emerald-500/10 px-2.5 py-1 rounded-lg">
            <Cpu className="w-3 h-3 text-emerald-400" />
            <div className="flex flex-col text-left">
              <span className="text-[6.5px] uppercase font-bold text-white/30 tracking-widest leading-none">PLATAFORMA</span>
              <span className="text-[8.5px] font-mono font-bold text-zinc-400 tracking-wide leading-none uppercase">{detectedEnv}</span>
            </div>
          </div>
        </div>
      </header>

      {/* 2. TAB NAVIGATION BAR (Compact / horizontally scrollable) */}
      <div className="w-full bg-[#0a0a0a] border-b border-white/5 px-4 md:px-6 py-2 shrink-0 overflow-x-auto scrollbar-hide flex items-center gap-1">
        <div className="flex items-center gap-1.5 w-full min-w-max">
          {tabs.map((tab) => {
            const IconComponent = tab.icon;
            const isTabActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 md:px-4 md:py-2 rounded-lg text-[10.5px] font-bold uppercase tracking-wider transition-all duration-200 active:scale-95 cursor-pointer touch-manipulation",
                  isTabActive
                    ? "bg-[#16c784]/15 text-[#16c784] border border-[#16c784]/25 shadow-[0_0_15px_rgba(22,199,132,0.05)] font-black"
                    : "text-zinc-500 hover:text-zinc-200 hover:bg-white/5 border border-transparent"
                )}
              >
                <IconComponent className={cn("w-3.5 h-3.5", isTabActive ? "text-[#16c784]" : "text-zinc-600")} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. CORE CONTENT WRAPPER */}
      <main className="flex-1 overflow-y-auto w-full custom-scrollbar">
        {renderTabContent()}
      </main>
    </div>
  );
}
