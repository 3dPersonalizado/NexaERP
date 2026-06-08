import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Tablet, 
  Monitor, 
  RotateCw, 
  Power, 
  AlertTriangle, 
  CheckCircle2, 
  DollarSign, 
  Clock, 
  ArrowUpRight, 
  Play, 
  Trash2, 
  RefreshCw,
  Search,
  Image,
  Eye,
  EyeOff,
  Check,
  Smartphone,
  Lock,
  ShieldAlert,
  Ban
} from 'lucide-react';
import { useStore, Sale } from '../store';
import { isDesktop } from '../lib/environment';

export default function PdvTotemAdmin() {
  const currentUser = useStore((state) => state.currentUser);
  const checkPermission = useStore((state) => state.checkPermission);

  const sales = useStore((state) => state.sales);
  const currentCashier = useStore((state) => state.currentCashier);
  const products = useStore((state) => state.products);
  const updateSaleStatus = useStore((state) => state.updateSaleStatus);
  const updateProduct = useStore((state) => state.updateProduct);
  const addSale = useStore((state) => state.addSale);
  const company = useStore((state) => state.company);
  const paymentMethods = useStore((state) => state.paymentMethods);

  const canConfigure = checkPermission('PDV Totem', 'configurar');
  const canAcessar = checkPermission('PDV Totem', 'acessar');

  const hasPixKey = useMemo(() => {
    const pixMethod = paymentMethods.find(m => m.type === 'pix');
    const methodPixKey = pixMethod?.pixKey;
    const companyPixKey = company?.pixKey;
    return !!(methodPixKey || companyPixKey);
  }, [paymentMethods, company]);

  const [isKioskActive, setIsKioskActive] = useState(false);
  const [kioskStatus, setKioskStatus] = useState<{ currentStep: string; cartCount: number; paymentStatus?: string } | null>(null);
  const [lastActionStatus, setLastActionStatus] = useState<string | null>(null);
  const [waitingPixRequest, setWaitingPixRequest] = useState<any | null>(null);
  const [waitingRequest, setWaitingRequest] = useState<any | null>(null);
  const [cashReceived, setCashReceived] = useState<string>('');

  const [electronKioskOpen, setElectronKioskOpen] = useState(false);
  const [electronIsFullscreen, setElectronIsFullscreen] = useState(false);
  const [kioskWindow, setKioskWindow] = useState<Window | null>(null);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // Prevent closing if secondary screen pop-up is active
      const isPopUpActive = kioskWindow && !kioskWindow.closed;
      const isElectronActive = isDesktop() && electronKioskOpen;
      
      if (isPopUpActive || isElectronActive) {
        const warningText = 'O Monitor Secundário do Totem está ativo. Por favor, feche a segunda tela primeiro para desligar o sistema principal.';
        e.preventDefault();
        e.returnValue = warningText;
        return warningText;
      }
    };

    const handleUnload = () => {
      // Force closure of secondary screen if main app crashes or closes
      if (kioskWindow && !kioskWindow.closed) {
        kioskWindow.close();
      }
      if (isDesktop() && (window as any).electron?.closeKioskWindow) {
        (window as any).electron.closeKioskWindow();
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('unload', handleUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('unload', handleUnload);
    };
  }, [kioskWindow, electronKioskOpen]);

  const [searchTerm, setSearchTerm] = useState('');

  const toggleTotemProduct = (productId: string, nextValue: boolean) => {
    if (!canConfigure) {
      alert("Permissão Insuficiente: Apenas administradores do Totem podem configurar os produtos do catálogo.");
      return;
    }
    updateProduct(productId, { totemHabilitado: nextValue }, 'Totem Operator');
    // Fast broadcast sync-state to keep Kiosk instantaneously up-to-date
    safePostMessage({
      type: 'sync-state',
      payload: {
        currentCashier: useStore.getState().currentCashier,
        products: useStore.getState().products.map(p => p.id === productId ? { ...p, totemHabilitado: nextValue } : p)
      }
    });
  };

  const filteredProducts = useMemo(() => {
    return products.filter(p => 
      !p.deleted && 
      p.active !== false &&
      (p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
       p.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
       (p.code && p.code.toLowerCase().includes(searchTerm.toLowerCase())))
    );
  }, [products, searchTerm]);

  // Poll kiosk status in Electron
  useEffect(() => {
    if (isDesktop()) {
      const checkStatus = () => {
        const bridge = (window as any).electron;
        if (bridge?.getKioskStatus) {
          bridge.getKioskStatus().then((status: any) => {
            setElectronKioskOpen(status.isOpen);
            setElectronIsFullscreen(status.isKiosk || status.isFullscreen);
          }).catch((e: any) => console.error('Error getting kiosk status:', e));
        }
      };
      
      checkStatus();
      const interval = setInterval(checkStatus, 2000);
      return () => clearInterval(interval);
    }
  }, []);

  // BroadcastChannel for cross-window operator control & telemetry pings
  const channelRef = useRef<BroadcastChannel | null>(null);

  const safePostMessage = (msg: any) => {
    try {
      if (channelRef.current) {
        channelRef.current.postMessage(msg);
      }
    } catch (e) {
      console.warn('BroadcastChannel error or channel closed:', e);
    }
  };

  useEffect(() => {
    let active = true;
    const channel = new BroadcastChannel('pdv-totem-channel');
    channelRef.current = channel;
    let lastHeartbeatTime = 0;

    const heartbeatCheck = setInterval(() => {
      if (!active) return;
      // 3 seconds timeout to declare kiosk offline
      if (Date.now() - lastHeartbeatTime > 3000) {
        setIsKioskActive(false);
        setKioskStatus(null);
      }
    }, 1000);

    // Regularly broadcast current cashier and product changes to keep Kiosk in perfect sync
    const syncStateInterval = setInterval(() => {
      if (!active) return;
      safePostMessage({
        type: 'sync-state',
        payload: {
          currentCashier: useStore.getState().currentCashier,
          products: useStore.getState().products
        }
      });
    }, 1500);

    channel.onmessage = (event) => {
      if (!active) return;
      const { type, payload } = event.data;
      if (type === 'kiosk-heartbeat') {
        lastHeartbeatTime = Date.now();
        setIsKioskActive(true);
        setKioskStatus({
          currentStep: payload.currentStep,
          cartCount: payload.cartCount,
          paymentStatus: payload.paymentStatus,
        });
        const status = payload.paymentStatus;
        if (status !== 'waiting_pix' && status !== 'waiting_cash' && status !== 'waiting_card') {
          setWaitingPixRequest(null);
          setWaitingRequest(null);
        }
      } else if (type === 'totem-pix-waiting') {
        const enriched = { ...payload, paymentType: 'pix' };
        setWaitingPixRequest(enriched);
        setWaitingRequest(enriched);
      } else if (type === 'totem-cash-waiting') {
        const enriched = { ...payload, paymentType: 'money' };
        setWaitingRequest(enriched);
        setCashReceived('');
      } else if (type === 'totem-card-waiting') {
        const enriched = { ...payload, paymentType: 'card' };
        setWaitingRequest(enriched);
      } else if (type === 'totem-pix-cancelled' || type === 'totem-payment-cancelled') {
        setWaitingPixRequest(null);
        setWaitingRequest(null);
      } else if (type === 'request-sync') {
        safePostMessage({
          type: 'sync-state',
          payload: {
            currentCashier: useStore.getState().currentCashier,
            products: useStore.getState().products
          }
        });
      }
    };

    return () => {
      active = false;
      clearInterval(heartbeatCheck);
      clearInterval(syncStateInterval);
      channelRef.current = null;
      try {
        channel.close();
      } catch (err) {
        console.error('Error closing channel:', err);
      }
    };
  }, []);

  // Totem Sales Calculation
  const totemSalesToday = useMemo(() => {
    const todayStr = new Date().toDateString();
    return sales.filter(s => {
      const isTotem = s.sellerLogin === 'totem-terminal' || s.sellerName === 'Terminal Autoatendimento';
      const isToday = new Date(s.timestamp).toDateString() === todayStr;
      return isTotem && isToday;
    });
  }, [sales]);

  const totalTotemSalesValue = useMemo(() => {
    return totemSalesToday
      .filter(s => s.status !== 'cancelado')
      .reduce((acc, s) => acc + s.total, 0);
  }, [totemSalesToday]);

  const pendingTotemSales = useMemo(() => {
    return totemSalesToday.filter(s => s.status === 'aguardando_separacao');
  }, [totemSalesToday]);

  const finishedTotemSales = useMemo(() => {
    return totemSalesToday.filter(s => s.status !== 'aguardando_separacao');
  }, [totemSalesToday]);

  // Action helpers and triggers
  const triggerAction = (type: string, description: string) => {
    safePostMessage({ type });
    setLastActionStatus(description);
    setTimeout(() => setLastActionStatus(null), 3000);
  };

  const handleApprovePayment = (amountReceived?: number, change?: number) => {
    const req = waitingRequest;
    if (!req) return;
    try {
      const salePayloadCopy = { ...req.salePayload };
      if (req.paymentType === 'money' && amountReceived !== undefined) {
        salePayloadCopy.receivedAmount = amountReceived;
        salePayloadCopy.change = change || 0;
      }

      const createdOrder = addSale(salePayloadCopy);
      if (createdOrder) {
        // Post both generic and specific success signals for highest robustness
        safePostMessage({
          type: 'totem-payment-approved',
          payload: { sale: createdOrder }
        });
        safePostMessage({
          type: 'totem-pix-approved',
          payload: { sale: createdOrder }
        });

        setWaitingRequest(null);
        setWaitingPixRequest(null);
        setCashReceived('');
        setLastActionStatus(`Pagamento aprovado e registrado! Pedido #${createdOrder.orderNumber}`);
        setTimeout(() => setLastActionStatus(null), 4000);
      } else {
        alert('Erro ao registrar a venda no ERP. Tente novamente.');
      }
    } catch (err: any) {
      alert('Erro ao registrar a venda: ' + (err?.message || err));
    }
  };

  const handleRefusePayment = () => {
    if (!waitingRequest) return;
    safePostMessage({
      type: 'totem-payment-refused'
    });
    safePostMessage({
      type: 'totem-pix-refused'
    });

    setWaitingRequest(null);
    setWaitingPixRequest(null);
    setCashReceived('');
    setLastActionStatus('Pagamento cancelado ou recusado.');
    setTimeout(() => setLastActionStatus(null), 4000);
  };

  const handleApprovePix = () => {
    handleApprovePayment();
  };

  const handleRefusePix = () => {
    handleRefusePayment();
  };

  const handleOpenKiosk = async () => {
    if (isDesktop() && (window as any).electron?.openKioskWindow) {
      try {
        const res = await (window as any).electron.openKioskWindow();
        if (res.success) {
          setElectronKioskOpen(true);
          setLastActionStatus('Totem aberto no monitor secundário.');
          setTimeout(() => setLastActionStatus(null), 3000);
        }
      } catch (err) {
        console.error('Error opening Electron kiosk window:', err);
      }
    } else {
      // Safe fallback on Web - avoids double slashes or protocol-relative URI issues
      const currentLoc = window.location.href.split('#')[0];
      const url = currentLoc + '#/pdv-totem/kiosk';
      const win = window.open(url, 'pdv-totem-kiosk-window', 'width=1024,height=768,menubar=no,status=no,toolbar=no,resizable=yes');
      if (win) {
        win.focus();
        setKioskWindow(win);
        setLastActionStatus('Kiosk aberto em nova janela.');
        setTimeout(() => setLastActionStatus(null), 3000);
      } else {
        alert('O bloqueador de pop-ups bloqueou o Kiosk. Por favor, autorize pop-ups nesta página.');
      }
    }
  };

  const handleOpenTotemControl = async () => {
    if (isDesktop() && (window as any).electron?.openTotemControlWindow) {
      try {
        const res = await (window as any).electron.openTotemControlWindow();
        if (res.success) {
          setLastActionStatus('Painel de Controle Assistido iniciado.');
          setTimeout(() => setLastActionStatus(null), 3000);
        }
      } catch (err) {
        console.error('Error opening Electron totem control window:', err);
      }
    } else {
      // Safe fallback on Web
      const currentLoc = window.location.href.split('#')[0];
      const url = currentLoc + '#/pdv-totem/kiosk?control=true';
      const win = window.open(url, 'pdv-totem-control-window', 'width=1024,height=768,menubar=yes,status=no,toolbar=no,resizable=yes');
      if (win) {
        win.focus();
        setLastActionStatus('Controle Assistido aberto em nova janela.');
        setTimeout(() => setLastActionStatus(null), 3000);
      } else {
        alert('O bloqueador de pop-ups bloqueou o controle. Por favor, autorize pop-ups nesta página.');
      }
    }
  };

  const handleCloseElectronKiosk = async () => {
    if (isDesktop() && (window as any).electron?.closeKioskWindow) {
      try {
        await (window as any).electron.closeKioskWindow();
        setElectronKioskOpen(false);
        setElectronIsFullscreen(false);
        setLastActionStatus('Totem fechado com sucesso.');
        setTimeout(() => setLastActionStatus(null), 3000);
      } catch (err) {
        console.error('Error closing Electron kiosk window:', err);
      }
    } else {
      // In web, close local child popup
      if (kioskWindow && !kioskWindow.closed) {
        kioskWindow.close();
        setKioskWindow(null);
      }
      triggerAction('close-kiosk', 'Remoto: Fechar Kiosk enviado.');
    }
  };

  const handleReloadElectronKiosk = async () => {
    if (isDesktop() && (window as any).electron?.reloadKioskWindow) {
      try {
        await (window as any).electron.reloadKioskWindow();
        setLastActionStatus('Totem recarregado.');
        setTimeout(() => setLastActionStatus(null), 3000);
      } catch (err) {
        console.error('Error reloading Electron kiosk window:', err);
      }
    } else {
      triggerAction('reload-kiosk', 'Remoto: Recarregar Kiosk enviado.');
    }
  };

  const handleToggleElectronFullscreen = async () => {
    if (isDesktop() && (window as any).electron?.toggleKioskFullscreen) {
      try {
        const res = await (window as any).electron.toggleKioskFullscreen();
        if (res.success) {
          setElectronIsFullscreen(res.isKiosk);
          setLastActionStatus(res.isKiosk ? 'Fullscreen ativado (Kiosk travado).' : 'Fullscreen desativado (Modo janela).');
          setTimeout(() => setLastActionStatus(null), 3000);
        }
      } catch (err) {
        console.error('Error toggling Electron fullscreen:', err);
      }
    }
  };

  const stepLabels: Record<string, string> = {
    start: 'Boas-vindas',
    customer: 'Identificação do Cliente',
    products: 'Catálogo de Produtos',
    cart: 'Carrinho de Compras',
    payment: 'Aguardando Pagamento',
    success: 'Sucesso (Pedido Gerado)'
  };

  // Automated secondary monitor / kiosk launcher inside Electron if active cashier exists
  useEffect(() => {
    if (isDesktop() && currentCashier && !electronKioskOpen && canConfigure) {
      handleOpenKiosk();
    }
  }, [currentCashier, canConfigure]);

  if (!canAcessar) {
    return (
      <div className="flex-1 bg-[#090909] p-6 text-zinc-300 font-sans min-h-[calc(100vh-3.5rem)] flex flex-col justify-center items-center text-center">
        <div className="max-w-md bg-[#121212] border border-white/5 rounded-3xl p-8 space-y-4 shadow-2xl">
          <Ban className="w-12 h-12 text-red-500 mx-auto animate-pulse" />
          <h1 className="text-sm font-black text-white uppercase tracking-wider font-mono">Acesso Negado</h1>
          <p className="text-[11px] text-zinc-400 uppercase leading-relaxed">
            Seu perfil operacional ({currentUser ? (useStore.getState().userRoles.find(r => r.id === currentUser.roleId)?.name || 'Colaborador') : 'Colaborador'}) não possui permissão para acessar o Painel de Controle do Totem.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-[#090909] p-6 text-zinc-300 font-sans min-h-[calc(100vh-3.5rem)] overflow-y-auto w-full max-w-7xl mx-auto space-y-6">
      
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-6">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Tablet className="w-5 h-5 text-emerald-500 animate-pulse" />
            <h1 className="text-xl font-black text-white uppercase tracking-wider font-mono">Painel de Controle do Totem</h1>
          </div>
          <p className="text-[10px] text-zinc-500 uppercase tracking-widest leading-none">Módulo de Monitoramento e Integração do Autoatendimento</p>
        </div>
        
        {/* Environment Status Badge */}
        <div className="flex items-center gap-2">
          {isDesktop() ? (
            <span className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full text-[9px] font-mono font-bold tracking-wide">
              MÉTODO INTEGRADO (DESKTOP/ELECTRON)
            </span>
          ) : (
            <span className="px-3 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-full text-[9px] font-mono font-bold tracking-wide">
              MÉTODO BROWSER WEB
            </span>
          )}
        </div>
      </div>

      {/* Critical Warning: PIX Key Config Alert */}
      {!hasPixKey && (
        <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-5 rounded-3xl flex items-start gap-4 shadow-xl select-none">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-500 animate-pulse" />
          <div className="space-y-1">
            <span className="text-[10px] font-mono font-black uppercase tracking-widest block text-red-500">Aviso Crítico de Configuração</span>
            <p className="text-[11px] uppercase font-black tracking-wide text-white">Chave PIX não cadastrada para o Totem</p>
            <p className="text-[10px] text-zinc-400 leading-normal uppercase">
              Chave PIX não cadastrada para o Totem. Cadastre uma chave PIX em Formas de Pagamento. O alerta continuará visível até que a chave seja cadastrada.
            </p>
          </div>
        </div>
      )}

      {/* Active waiting payment Confirmation panel (PIX, Cash, Cards) */}
      {waitingRequest && (
        <div className="bg-[#121212] border-2 border-amber-500/30 rounded-3xl p-6 shadow-2xl flex flex-col gap-6 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-2 h-full bg-amber-500" />
          
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-white/5 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 animate-bounce" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[8px] font-black uppercase font-mono tracking-widest">
                    {waitingRequest.paymentType === 'pix' ? 'CONFIRMAÇÃO DE PIX REQUERIDA' : 
                     waitingRequest.paymentType === 'money' ? 'RECEBIMENTO EM DINHEIRO REQUERIDO' : 
                     'CONFIRMAÇÃO DE CARTÃO REQUERIDA'}
                  </span>
                  <span className="text-[9px] text-zinc-500 font-mono font-bold">Session: {waitingRequest.id ? waitingRequest.id.split('-')[1] : 'Totem #1'}</span>
                </div>
                <h2 className="text-sm font-black text-white uppercase tracking-tight mt-1">
                  Totem aguardando aprovação de R$ {waitingRequest.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </h2>
              </div>
            </div>

            <div className="text-right text-[10px] font-mono text-zinc-550">
              <span className="text-zinc-500 font-bold uppercase">Status:</span>{' '}
              <span className="text-amber-400 font-black uppercase animate-pulse">
                {waitingRequest.paymentType === 'pix' ? 'Aguardando PIX' :
                 waitingRequest.paymentType === 'money' ? 'Aguardando Recebimento' :
                 'Aguardando Maquininha/NFC'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-2">
            {/* Left side: Client & Items List */}
            <div className="space-y-3">
              <div className="text-[10px] uppercase font-bold text-zinc-400">Dados do Pedido</div>
              <div className="bg-black/30 p-4 border border-white/5 rounded-2xl space-y-2">
                <div className="text-[10px] font-mono">
                  <span className="text-zinc-500">Cliente:</span>{' '}
                  <strong className="text-white uppercase font-black">{waitingRequest.clientName || 'Consumidor Final'}</strong>
                </div>
                <div className="text-[10px] font-mono">
                  <span className="text-zinc-500">Forma escolhida:</span>{' '}
                  <strong className="text-amber-400 uppercase font-black">{waitingRequest.chosenMethod?.name || 'Totem'}</strong>
                  {waitingRequest.paymentType === 'pix' && (
                    <span className="block text-[8px] text-zinc-500 mt-0.5">
                      Chave PIX: {waitingRequest.chosenMethod?.pixKey || 'Padrão da Empresa'}
                    </span>
                  )}
                </div>
                
                <div className="space-y-1.5 pt-1 border-t border-white/5">
                  <span className="text-[9px] text-zinc-500 uppercase tracking-wider block font-bold">Itens no Carrinho:</span>
                  <div className="max-h-24 overflow-y-auto space-y-1 pr-1">
                    {waitingRequest.salePayload?.items?.map((item: any, idx: number) => (
                      <div key={idx} className="flex justify-between items-center text-[10px] font-mono text-zinc-455">
                        <span className="truncate max-w-[200px]">{item.name}</span>
                        <span>{item.quantity}x R$ {item.price.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Right side: Payment Method specific action field & Totals */}
            <div className="space-y-3">
              {waitingRequest.paymentType === 'money' ? (
                <>
                  <div className="text-[10px] uppercase font-bold text-zinc-400">Controle de Troco (Operador)</div>
                  <div className="bg-black/30 p-4 border border-white/5 rounded-2xl space-y-3">
                    <div className="space-y-1">
                      <label className="text-[8px] font-mono text-zinc-500 uppercase block">Valor Entregue pelo Cliente (R$)</label>
                      <div className="flex gap-2">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Ex: 50.00"
                          value={cashReceived}
                          onChange={(e) => setCashReceived(e.target.value)}
                          className="flex-1 bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-white font-mono text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
                        />
                        <button
                          onClick={() => {
                            // Suggest bill payment options
                            const totalVal = waitingRequest.total;
                            const rounded = Math.ceil(totalVal / 10) * 10;
                            setCashReceived(rounded.toFixed(2));
                          }}
                          className="px-3 py-2 bg-white/5 hover:bg-white/10 rounded-xl text-[9px] uppercase font-black"
                          title="Sugerir nota comum"
                        >
                          Sugerir Valor
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/5 text-[10px] font-mono">
                      <div>
                        <span className="text-zinc-500 block">Total Compra:</span>
                        <strong className="text-white">R$ {waitingRequest.total.toFixed(2)}</strong>
                      </div>
                      <div>
                        {parseFloat(cashReceived) >= waitingRequest.total ? (
                          <>
                            <span className="text-zinc-500 block">Troco do Cliente:</span>
                            <strong className="text-emerald-400 text-xs">R$ {(parseFloat(cashReceived) - waitingRequest.total).toFixed(2)}</strong>
                          </>
                        ) : (
                          <>
                            <span className="text-zinc-500 block">Faltando:</span>
                            <strong className="text-red-400 text-xs">R$ {(waitingRequest.total - (parseFloat(cashReceived) || 0)).toFixed(2)}</strong>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[10px] uppercase font-bold text-zinc-400 font-sans">Status do Recebimento</div>
                  <div className="bg-black/30 p-4 border border-white/5 rounded-2xl h-[126px] flex flex-col justify-center items-center text-center space-y-2">
                    {waitingRequest.paymentType === 'pix' ? (
                      <>
                        <div className="text-amber-400 text-xs font-bold uppercase animate-pulse">Aguardando Recebimento do PIX</div>
                        <p className="text-[8.5px] text-zinc-500 max-w-[280px] leading-relaxed uppercase">
                          Valide se o PIX de <strong>R$ {waitingRequest.total.toFixed(2)}</strong> constou no extrato ou gerência financeira e clique em confirmar.
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="text-amber-400 text-xs font-bold uppercase animate-pulse">Aprove transação na Maquininha</div>
                        <p className="text-[8.5px] text-zinc-500 max-w-[280px] leading-relaxed uppercase">
                          Finalize o valor de <strong>R$ {waitingRequest.total.toFixed(2)}</strong> no cartão de {waitingRequest.chosenMethod?.name || 'Débito/Crédito'} e confirme aqui após concluir.
                        </p>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-2 border-t border-white/5">
            <button
              onClick={handleRefusePayment}
              className="w-full sm:w-auto px-6 py-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 rounded-xl text-[10px] uppercase font-black tracking-widest transition-all cursor-pointer font-sans"
            >
              Cancelar Pagamento
            </button>
            
            <button
              onClick={() => {
                if (waitingRequest.paymentType === 'money') {
                  const val = parseFloat(cashReceived) || 0;
                  handleApprovePayment(val, val - waitingRequest.total);
                } else {
                  handleApprovePayment();
                }
              }}
              disabled={waitingRequest.paymentType === 'money' && !(parseFloat(cashReceived) >= waitingRequest.total)}
              className={`w-full sm:w-auto px-8 py-3 rounded-xl text-[10px] uppercase font-black tracking-widest transition-all shadow-lg flex items-center justify-center gap-2 font-sans ${
                waitingRequest.paymentType === 'money' && !(parseFloat(cashReceived) >= waitingRequest.total)
                  ? 'bg-zinc-800 text-zinc-650 border border-zinc-700 cursor-not-allowed'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-black shadow-emerald-500/20 active:scale-95 cursor-pointer'
              }`}
            >
              <Check className="w-4 h-4 stroke-[3.5]" />
              {waitingRequest.paymentType === 'money' ? 'Confirmar Recebimento em Dinheiro' : 
               waitingRequest.paymentType === 'pix' ? 'Confirmar Recebimento de PIX' :
               'Confirmar Pagamento em Cartão'}
            </button>
          </div>
        </div>
      )}

      {/* Grid: Overview Cards & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Card 1: System and Cashier Status */}
        <div className="bg-[#121212] border border-white/5 rounded-3xl p-5 space-y-4">
          <h2 className="text-xs font-black text-white/50 uppercase tracking-widest border-b border-white/5 pb-2">Status do Caixa Geral</h2>
          
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] text-zinc-500 uppercase">Caixa Atual:</span>
            {currentCashier ? (
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[9px] font-bold uppercase font-mono">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                Aberto (#{currentCashier.id.substring(0, 5).toUpperCase()})
              </span>
            ) : (
              <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/10 border border-red-500/20 text-red-500 text-[9px] font-bold uppercase font-mono">
                Fechado
              </span>
            )}
          </div>

          <div className="bg-black/30 rounded-2xl p-4 border border-white/5 space-y-2">
            <div className="flex justify-between items-center text-[9px]">
              <span className="text-zinc-500 uppercase">Faturamento do Totem (Hoje):</span>
              <span className="text-white font-bold font-mono">R$ {totalTotemSalesValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex justify-between items-center text-[9px]">
              <span className="text-zinc-500 uppercase">Total de Pedidos Gerados:</span>
              <span className="text-zinc-400 font-bold font-mono">{totemSalesToday.length}</span>
            </div>
          </div>

          {!currentCashier && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-500/5 border border-amber-500/15 text-amber-500">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="text-[9px] uppercase leading-relaxed font-semibold">
                O caixa geral está fechado. O terminal kiosk apresentará "Terminal Fora de Serviço" e bloqueará novas compras de clientes de forma automática.
              </p>
            </div>
          )}
        </div>

        {/* Card 2: Kiosk Monitoring / Second Screen Heartbeat */}
        <div className="bg-[#121212] border border-white/5 rounded-3xl p-5 space-y-4">
          <h2 className="text-xs font-black text-white/50 uppercase tracking-widest border-b border-white/5 pb-2">Status do Terminal Kiosk</h2>
          
          <div className="flex items-center justify-between pb-2">
            <span className="text-[10px] text-zinc-500 uppercase">Identificador:</span>
            <span className="text-xs font-black text-white font-mono uppercase">TOTEM-CLIENTE-01</span>
          </div>

          {isDesktop() ? (
            /* Electron Native Status Details */
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-zinc-500 uppercase">Janela Nativa:</span>
                {electronKioskOpen ? (
                  <span className="px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full text-[9px] font-bold uppercase font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Aberta / Ativa
                  </span>
                ) : (
                  <span className="px-2.5 py-1 bg-red-500/10 border border-red-500/20 text-red-400 rounded-full text-[9px] font-bold uppercase font-mono flex items-center gap-1">
                    Fechada / Inativa
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-zinc-500 uppercase">Modo Kiosk OS:</span>
                {electronIsFullscreen ? (
                  <span className="px-2.5 py-1 bg-amber-500/10 border border-amber-500/20 text-amber-500 rounded-full text-[9px] font-bold uppercase font-mono flex items-center gap-1">
                    Travado (Tela Cheia)
                  </span>
                ) : (
                  <span className="px-2.5 py-1 bg-zinc-800 text-zinc-400 rounded-full text-[9px] font-bold uppercase font-mono flex items-center gap-1">
                    Modo Janela
                  </span>
                )}
              </div>
            </div>
          ) : (
            /* Web Fallback Status */
            <div className="flex items-center justify-between">
              <span className="text-[10px] text-zinc-500 uppercase">Segunda Tela:</span>
              {isKioskActive ? (
                <span className="px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full text-[9px] font-bold uppercase font-mono flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Conectada
                </span>
              ) : (
                <span className="px-2.5 py-1 bg-zinc-800 text-zinc-400 rounded-full text-[9px] font-bold uppercase font-mono flex items-center gap-1">
                  Offline / Fechada
                </span>
              )}
            </div>
          )}

          {(isKioskActive || (isDesktop() && electronKioskOpen)) && kioskStatus && (
            <div className="bg-black/30 rounded-2xl p-4 border border-white/5 space-y-1.5 text-[9px]">
              <div className="flex justify-between">
                <span className="text-zinc-500 uppercase">Fluxo do Cliente:</span>
                <span className="text-emerald-400 font-bold uppercase">{stepLabels[kioskStatus.currentStep] || kioskStatus.currentStep}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500 uppercase">Carrinho Atual:</span>
                <span className="text-white font-bold">{kioskStatus.cartCount} item(s)</span>
              </div>
            </div>
          )}

          {!isKioskActive && !(isDesktop() && electronKioskOpen) && (
            <p className="text-[9px] text-zinc-500 uppercase leading-relaxed text-center py-2">
              Segunda tela inativa. Clique em "Abrir Tela" para iniciar a experiência do cliente.
            </p>
          )}
        </div>

        {/* Card 3: Window Controls & Secondary Display Instructions */}
        <div className="bg-[#121212] border border-white/5 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/5 pb-2">
            <h2 className="text-xs font-black text-white/50 uppercase tracking-widest border-b border-white/5 pb-2">Controles da Segunda Tela</h2>
            <div className="flex gap-1.5">
              {isDesktop() && (
                <span className="text-[7px] px-1.5 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-md font-mono font-bold uppercase tracking-wider">
                  Desktop Native
                </span>
              )}
              {!canConfigure && (
                <span className="text-[7px] px-1.5 py-0.5 bg-amber-500/10 border border-amber-500/30 text-amber-500 rounded-md font-mono font-bold uppercase tracking-wider flex items-center gap-1">
                  <Lock className="w-2 h-2" /> Monitoramento (Apenas)
                </span>
              )}
            </div>
          </div>
          
          {isDesktop() ? (
            /* Electron Native Controls */
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleOpenKiosk}
                  className={`py-2.5 px-3 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-lg active:scale-95 cursor-pointer ${
                    electronKioskOpen 
                      ? 'bg-zinc-800 text-zinc-400 border border-zinc-700' 
                      : 'bg-emerald-500 hover:bg-emerald-400 text-black'
                  }`}
                >
                  <Play className="w-3.5 h-3.5" /> Abrir Totem
                </button>
                <button
                  onClick={handleCloseElectronKiosk}
                  disabled={!electronKioskOpen}
                  className={`py-2.5 px-3 disabled:opacity-40 text-zinc-400 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    !canConfigure 
                      ? 'bg-zinc-900 border border-zinc-800 text-zinc-650 cursor-not-allowed' 
                      : 'bg-zinc-800 hover:bg-red-500 hover:text-white'
                  }`}
                  title={!canConfigure ? "Apenas Administradores do Totem podem fechar o kiosk" : ""}
                >
                  {!canConfigure ? <Lock className="w-3 h-3 text-amber-500 shrink-0" /> : <Power className="w-3.5 h-3.5" />}
                  Fechar Totem
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    if (!canConfigure) {
                      alert("Permissão Insuficiente: Apenas administradores do Totem podem recarregar a janela.");
                      return;
                    }
                    handleReloadElectronKiosk();
                  }}
                  disabled={!electronKioskOpen}
                  className={`py-2.5 px-3 disabled:opacity-40 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    !canConfigure 
                      ? 'bg-zinc-900 border border-zinc-800 text-zinc-650 cursor-not-allowed' 
                      : 'bg-zinc-800 hover:bg-zinc-700 text-white'
                  }`}
                  title={!canConfigure ? "Apenas Administradores" : ""}
                >
                  {!canConfigure ? <Lock className="w-3 h-3 text-amber-500 shrink-0" /> : <RotateCw className="w-3.5 h-3.5" />}
                  Recarregar
                </button>
                <button
                  onClick={() => {
                    if (!canConfigure) {
                      alert("Permissão Insuficiente: Apenas administradores do Totem podem alternar o modo kiosk.");
                      return;
                    }
                    handleToggleElectronFullscreen();
                  }}
                  disabled={!electronKioskOpen}
                  className={`py-2.5 px-3 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    !canConfigure 
                      ? 'bg-zinc-900 border border-zinc-800 text-zinc-650 cursor-not-allowed'
                      : electronIsFullscreen 
                      ? 'bg-amber-500 text-black hover:bg-amber-400' 
                      : 'bg-[#1a1a1a] border border-white/5 text-white hover:bg-zinc-700 disabled:opacity-40'
                  }`}
                  title={!canConfigure ? "Apenas Administradores" : ""}
                >
                  {!canConfigure ? <Lock className="w-3 h-3 text-amber-500 shrink-0" /> : <Monitor className="w-3.5 h-3.5" />}
                  {electronIsFullscreen ? 'Modo Janela' : 'Alternar Kiosk'}
                </button>
              </div>

              <button
                onClick={() => {
                  if (!canConfigure) {
                    alert("Permissão Insuficiente: Apenas administradores podem resetar a sessão do cliente.");
                    return;
                  }
                  triggerAction('reset-kiosk', 'Remoto: Resetar Sessão enviado.');
                }}
                disabled={!isKioskActive && !electronKioskOpen}
                className="w-full py-2 bg-zinc-900 border border-white/5 hover:bg-zinc-850 disabled:opacity-30 text-zinc-400 hover:text-white rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
              >
                {!canConfigure ? <Lock className="w-3 h-3 text-amber-500 shrink-0" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Limpar Sessão do Cliente
              </button>

              <button
                onClick={handleOpenTotemControl}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-550 text-white rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Visualizar/Controlar Totem
              </button>
            </div>
          ) : (
            /* Web Browser Controls */
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleOpenKiosk}
                  className="py-2.5 px-3 bg-emerald-500 hover:bg-emerald-400 text-black rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-lg active:scale-95 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Abrir Tela
                </button>
                <button
                  onClick={() => {
                    if (!canConfigure) {
                      alert("Permissão Insuficiente: Apenas administradores do Totem podem fechar o terminal de autoatendimento.");
                      return;
                    }
                    triggerAction('close-kiosk', 'Remoto: Fechar Kiosk enviado.');
                  }}
                  disabled={!isKioskActive}
                  className={`py-2.5 px-3 disabled:opacity-40 text-zinc-400 rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    !canConfigure 
                      ? 'bg-zinc-900 border border-zinc-800 text-zinc-650 cursor-not-allowed' 
                      : 'bg-zinc-800 hover:bg-red-500 hover:text-white'
                  }`}
                  title={!canConfigure ? "Apenas Administradores" : ""}
                >
                  {!canConfigure ? <Lock className="w-3 h-3 text-amber-500 shrink-0" /> : <Power className="w-3.5 h-3.5" />}
                  Fechar Tela
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    if (!canConfigure) {
                      alert("Permissão Insuficiente: Apenas administradores do Totem podem recarregar o kiosk.");
                      return;
                    }
                    triggerAction('reload-kiosk', 'Remoto: Recarregar Kiosk enviado.');
                  }}
                  disabled={!isKioskActive}
                  className={`py-2.5 px-3 disabled:opacity-40 text-white rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    !canConfigure 
                      ? 'bg-zinc-900 border border-zinc-800 text-zinc-650 cursor-not-allowed'
                      : 'bg-zinc-800 hover:bg-zinc-700'
                  }`}
                  title={!canConfigure ? "Apenas Administradores" : ""}
                >
                  {!canConfigure ? <Lock className="w-3 h-3 text-amber-500 shrink-0" /> : <RotateCw className="w-3.5 h-3.5" />}
                  Recarregar
                </button>
                <button
                  onClick={() => {
                    if (!canConfigure) {
                      alert("Permissão Insuficiente: Apenas administradores do Totem podem limpar a sessão do cliente.");
                      return;
                    }
                    triggerAction('reset-kiosk', 'Remoto: Resetar Sessão enviado.');
                  }}
                  disabled={!isKioskActive}
                  className={`py-2.5 px-3 disabled:opacity-40 text-white rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                    !canConfigure 
                      ? 'bg-zinc-900 border border-zinc-800 text-zinc-650 cursor-not-allowed'
                      : 'bg-zinc-800 hover:bg-zinc-700'
                  }`}
                  title={!canConfigure ? "Apenas Administradores" : ""}
                >
                  {!canConfigure ? <Lock className="w-3 h-3 text-amber-500 shrink-0" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  Limpar Sessão
                </button>
              </div>

              <button
                onClick={handleOpenTotemControl}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-550 text-white rounded-xl text-[9px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-95 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" /> Visualizar/Controlar Totem
              </button>
            </div>
          )}

          {lastActionStatus && (
            <p className="text-[8px] text-center text-emerald-400 uppercase font-mono font-bold tracking-widest">{lastActionStatus}</p>
          )}
        </div>

      </div>

      {/* Secondary Monitor Instructions */}
      <div className="bg-[#121212]/30 border border-white/5 rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2.5 text-zinc-400">
          <Monitor className="w-4 h-4 text-emerald-500" />
          <h3 className="text-xs font-black uppercase tracking-wider text-white">Instruções para Monitor Touch Secundário</h3>
        </div>
        
        {isDesktop() ? (
          /* Native Electron process guidelines */
          <div className="text-[9px] leading-relaxed uppercase text-zinc-500 space-y-1.5 font-medium pl-6">
            <p>1. Ligue o monitor secundário (geralmente posicionado de frente para o cliente e com tecnologia touchscreen).</p>
            <p>2. Clique em <strong className="text-emerald-400">"Abrir Totem"</strong> acima na barra de controle. O sistema criará a janela nativa.</p>
            <p>3. Como a janela nativa é criada inicialmente em modo janela, você pode livremente <strong className="text-white">arrastá-la para o monitor secundário</strong>.</p>
            <p>4. Uma vez posicionada no monitor touch, clique no botão <strong className="text-amber-500">"Alternar Kiosk"</strong> no ERP Principal.</p>
            <p>5. Pronto! A janela nativa entrará em <strong className="text-emerald-400 font-bold">modo Kiosk real (fullscreen bloqueado e sem bordas)</strong> naquela tela. O cliente não consegue fechar e a operação fica 100% segura!</p>
          </div>
        ) : (
          /* Web fallback guidelines */
          <div className="text-[9px] leading-relaxed uppercase text-zinc-500 space-y-1.5 font-medium pl-6">
            <p>1. Ligue o monitor secundário (geralmente posicionado virado para o cliente e com tecnologia Touchscreen).</p>
            <p>2. Clique no botão de <strong className="text-emerald-400">"Abrir Tela"</strong> acima para criar a janela reservada ao cliente.</p>
            <p>3. Arraste a nova janela de autoatendimento gerada para a tela do monitor touch secundário.</p>
            <p>4. No teclado do monitor secundário, pressione <strong className="text-zinc-300 font-mono">F11</strong> para colocá-la em Tela Cheia (Fullscreen/Kiosk mode).</p>
            <p>5. Pronto! O cliente operará o fluxo limpo, enquanto você monitora transações e controla a tela aqui pelo ERP.</p>
          </div>
        )}
      </div>

      {/* Catálogo Totem */}
      <div className="bg-[#121212] border border-white/5 rounded-3xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Tablet className="w-4 h-4 text-emerald-500" />
              <h2 className="text-xs font-black text-white uppercase tracking-widest">Catálogo Totem</h2>
            </div>
            <p className="text-[8px] text-zinc-550 uppercase font-mono tracking-wider leading-none">Gerencie quais produtos do estoque aparecem no terminal de autoatendimento</p>
          </div>
          
          <div className="relative w-full md:w-64">
            <Search className="w-3 h-3 text-zinc-550 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar por nome, código ou categoria..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-black/30 border border-white/5 rounded-xl py-1.5 pl-8 pr-4 text-[9px] uppercase tracking-wider text-white placeholder-zinc-550 focus:outline-none focus:border-emerald-500/30 transition-all font-mono"
            />
          </div>
        </div>

        <div className="overflow-x-auto max-h-[300px]">
          {filteredProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-zinc-650 text-center uppercase tracking-wider text-[9px] space-y-1.5">
              <span>Nenhum produto cadastrado no estoque ou filtro sem resultados</span>
            </div>
          ) : (
            <table className="w-full text-left border-collapse font-mono text-[9px]">
              <thead>
                <tr className="border-b border-white/5 text-zinc-500 text-[8px] uppercase">
                  <th className="pb-2.5 pl-2 font-black">IMAGEM</th>
                  <th className="pb-2.5 font-black">PRODUTO</th>
                  <th className="pb-2.5 font-black">CATEGORIA</th>
                  <th className="pb-2.5 text-right font-black">VALOR</th>
                  <th className="pb-2.5 text-center font-black">ESTOQUE</th>
                  <th className="pb-2.5 pr-2 text-right font-black">STATUS NO TOTEM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-zinc-300">
                {filteredProducts.map(p => {
                  const isEnabled = p.totemHabilitado !== false;
                  return (
                    <tr key={p.id} className="hover:bg-white/[0.01]">
                      <td className="py-2">
                        {p.image ? (
                          <img
                            src={p.image}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-lg object-cover bg-zinc-900 border border-white/5"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-white/5 flex items-center justify-center text-zinc-600">
                            <Image className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </td>
                      <td className="py-2">
                        <div className="font-bold text-white uppercase font-sans text-[10px]">{p.name}</div>
                        <div className="text-[8px] text-zinc-500 font-mono mt-0.5">CÓD: {p.code || 'S/C'}</div>
                      </td>
                      <td className="py-2 uppercase text-zinc-400 font-sans">{p.category || 'Outros'}</td>
                      <td className="py-2 text-right font-bold text-emerald-400">
                        R$ {p.price.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 text-center">
                        <span className={`font-mono font-bold ${p.stock <= p.minStock ? 'text-amber-500' : 'text-zinc-400'}`}>
                          {p.stock} {p.unit || 'un'}
                        </span>
                      </td>
                      <td className="py-2 pr-2 text-right">
                        <button
                          onClick={() => toggleTotemProduct(p.id, !isEnabled)}
                          disabled={!canConfigure}
                          className={`px-3 py-1.5 rounded-xl text-[8px] font-black uppercase tracking-wider transition-all inline-flex items-center gap-1.5 cursor-pointer active:scale-95 ${
                            !canConfigure
                              ? 'bg-zinc-900 border border-zinc-800 text-zinc-650 cursor-not-allowed'
                              : isEnabled
                              ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:bg-emerald-500/20'
                              : 'bg-red-500/5 border border-red-500/10 text-red-400 hover:bg-red-500/15'
                          }`}
                          title={!canConfigure ? "Apenas Administradores do Totem podem configurar produtos" : ""}
                        >
                          {!canConfigure ? (
                            <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                          ) : isEnabled ? (
                            <Eye className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-red-400 shrink-0" />
                          )}
                          {isEnabled ? 'Habilitado (Visível)' : 'Oculto no Totem'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Daily Sales and Pending Orders List */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 pt-2">
        
        {/* Left Table: Outstanding Pending Orders */}
        <div className="bg-[#121212] border border-white/5 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/5 pb-2">
            <div className="flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-500 animate-pulse" />
              <h3 className="text-xs font-black text-white uppercase tracking-widest">Pedidos Pendentes ({pendingTotemSales.length})</h3>
            </div>
            <span className="text-[8px] px-2 py-0.5 bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-full font-bold uppercase">Aguardando Atendimento</span>
          </div>

          <div className="overflow-x-auto min-h-[220px]">
            {pendingTotemSales.length === 0 ? (
              <div className="flex flex-col items-center justify-center min-h-[180px] text-zinc-650 text-center uppercase tracking-wider text-[9px] space-y-1.5">
                <CheckCircle2 className="w-8 h-8 text-zinc-800" />
                <span>Nenhum pedido do kiosk pendente de triagem</span>
              </div>
            ) : (
              <table className="w-full text-left border-collapse font-mono text-[9px]">
                <thead>
                  <tr className="border-b border-white/5 text-zinc-500 text-[8px] uppercase">
                    <th className="pb-2 font-black">PEDIDO</th>
                    <th className="pb-2 font-black">CLIENTE</th>
                    <th className="pb-2 font-black">PRODUTOS</th>
                    <th className="pb-2 font-black text-right">VALOR</th>
                    <th className="pb-2 font-black text-center">AÇÃO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-300">
                  {pendingTotemSales.map(order => (
                    <tr key={order.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 font-bold text-white text-[10px]">#{order.orderNumber}</td>
                      <td className="py-2.5 pr-2 truncate max-w-[100px] uppercase font-sans">
                        {order.clientId ? `Cliente ID` : 'Consumidor Final'}
                      </td>
                      <td className="py-2.5 pr-2 max-w-[150px] truncate uppercase" title={order.items.map(i => `${i.name} (${i.quantity}x)`).join(', ')}>
                        {order.items.map(i => `${i.name} (x${i.quantity})`).join(', ')}
                      </td>
                      <td className="py-2.5 text-right font-bold text-white">R$ {order.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                      <td className="py-2.5 text-center">
                        <button
                          onClick={() => {
                            if (confirm(`Deseja aprovar e faturar o pedido #${order.orderNumber}?`)) {
                              updateSaleStatus(order.id, 'finalizado');
                            }
                          }}
                          className="px-2.5 py-1 bg-emerald-500 text-black hover:bg-emerald-400 rounded-lg text-[8px] uppercase font-bold tracking-wider transition-all scale-95"
                        >
                          Faturar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right Table: Historic Completed/Failed Sales */}
        <div className="bg-[#121212] border border-white/5 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/5 pb-2">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              <h3 className="text-xs font-black text-white uppercase tracking-widest">Vendas Concluídas ({finishedTotemSales.length})</h3>
            </div>
            <span className="text-[8px] px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full font-bold uppercase">Hoje</span>
          </div>

          <div className="overflow-x-auto min-h-[220px]">
            {finishedTotemSales.length === 0 ? (
              <div className="flex flex-col items-center justify-center min-h-[180px] text-zinc-650 text-center uppercase tracking-wider text-[9px] space-y-1.5">
                <DollarSign className="w-8 h-8 text-zinc-800" />
                <span>Nenhuma venda concluída hoje neste totem</span>
              </div>
            ) : (
              <table className="w-full text-left border-collapse font-mono text-[9px]">
                <thead>
                  <tr className="border-b border-white/5 text-zinc-500 text-[8px] uppercase">
                    <th className="pb-2 font-black">PEDIDO</th>
                    <th className="pb-2 font-black">PRODUTOS</th>
                    <th className="pb-2 font-black">STATUS</th>
                    <th className="pb-2 font-black text-right">VALOR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-zinc-300">
                  {finishedTotemSales.map(order => (
                    <tr key={order.id} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 font-bold text-white text-[10px]">#{order.orderNumber}</td>
                      <td className="py-2.5 pr-2 max-w-[180px] truncate uppercase">
                        {order.items.map(i => `${i.name} (x${i.quantity})`).join(', ')}
                      </td>
                      <td className="py-2.5 pr-2">
                        {order.status === 'cancelado' ? (
                          <span className="px-1.5 py-0.5 bg-red-500/10 border border-red-500/20 text-red-500 text-[8px] font-bold uppercase rounded-md font-sans">Cancelado</span>
                        ) : (
                          <span className="px-1.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[8px] font-bold uppercase rounded-md font-sans">{order.status}</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-bold text-white">R$ {order.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

      </div>

    </div>
  );
}
